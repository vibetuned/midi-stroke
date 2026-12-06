#!/usr/bin/env python3
"""Decode BLE-MIDI traffic to/from a ROLI piano out of an Android Bluetooth
HCI snoop log — the companion probe to src/utils/keyLights.ts for checking
what the official ROLI app sends that midi-stroke doesn't (or vice versa).

Capture on the Android device (no root needed):
  1. Settings > Developer options > "Enable Bluetooth HCI snoop log",
     then toggle Bluetooth OFF and ON (the log only starts on a fresh stack).
  2. Reproduce: connect the ROLI in the official app / the trainer and drive
     the lights you want to trace.
  3. Pull the log:  adb bugreport trace.zip
  4. Decode:        python3 scripts/decode-btsnoop.py trace.zip

Accepts a bugreport .zip (finds btsnoop_hci.log inside) or a bare btsnoop
file. TX = phone -> piano (light guide, SysEx config); RX = piano -> phone
(key presses). ROLI SysEx frames are parsed and checksum-verified against
the protocol in keyLights.ts; unknown commands are flagged — those are the
ones to investigate. stdlib only.

Options:
  --handle 0x00NN  only decode this ATT handle (default: auto-detect the
                   MIDI I/O characteristic from GATT discovery, falling back
                   to every handle carrying BLE-MIDI-shaped writes)
  --raw            also hex-dump every ATT payload before decoding
"""

import io
import struct
import sys
import zipfile

MIDI_IO_UUID = bytes.fromhex("7772E5DB38684112A1A9F2669D106BF3")
ROLI_SYSEX_HEADER = bytes([0x00, 0x21, 0x10, 0x77])

BTSNOOP_MAGIC = b"btsnoop\x00"
# btsnoop timestamps are microseconds since 0001-01-01; this offset maps to unix.
BTSNOOP_EPOCH_DELTA_US = 0x00DCDDB30F2F8000

NOTE_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"]


def note_name(n: int) -> str:
    return f"{NOTE_NAMES[n % 12]}{n // 12 - 1}"


def lumi_checksum(cmd: bytes) -> int:
    c = len(cmd)
    for b in cmd:
        c = (c * 3 + b) & 0xFF
    return c & 0x7F


def parse_roli_sysex(frame: bytes) -> str:
    """frame = full F0..F7 bytes. Returns a one-line annotation."""
    body = frame[1:-1]
    if len(body) < 5 or body[:4] != ROLI_SYSEX_HEADER:
        return "SysEx (non-ROLI or short): " + frame.hex(" ")
    dev, payload = body[4], body[5:]
    # Frames are <command bytes> <checksum>; every observed length uses the
    # same rolling checksum keyLights.ts sends for the fixed 8-byte commands.
    cmd, chk = payload[:-1], payload[-1] if payload else 0
    ok = "chk OK" if lumi_checksum(cmd) == chk else f"CHK BAD (expect {lumi_checksum(cmd):02x})"
    who = f"dev={dev:02x}" + (" (reply)" if dev & 0x40 else "")
    note = ""
    if len(cmd) == 8 and cmd[0] == 0x10 and cmd[1] == 0x30:
        pc = ((cmd[2] >> 5) & 3) | (cmd[3] << 2)
        note = f"ROLI set ROOT KEY pc={pc} ({NOTE_NAMES[pc % 12]}) {who} [{ok}]"
    elif len(cmd) == 8 and cmd[0] == 0x10 and cmd[1] == 0x60:
        note = f"ROLI set SCALE bytes={cmd[2]:02x} {cmd[3]:02x} {who} [{ok}]"
    elif len(cmd) == 8 and cmd[0] == 0x10 and cmd[1] == 0x40:
        v = ((cmd[2] >> 5) & 3) | (cmd[3] << 2)
        note = f"ROLI set BRIGHTNESS {v}% {who} [{ok}]"
    # BLOCKS protocol (open-sourced in JUCE juce_blocks_basics), as spoken
    # by the official ROLI app — observed on a ROLI Piano M over BLE:
    elif len(cmd) == 3 and cmd[0] == 0x01:
        note = f"BLOCKS control 01 {cmd[1]:02x} {cmd[2]:02x} {who} [{ok}]"
    elif len(cmd) > 3 and cmd[0] == 0x02:
        note = (f"BLOCKS program chunk seq={cmd[1]:02x} ({len(cmd) - 3} bytes 7-bit-packed) "
                f"{who} [{ok}]")
        return note  # chunks are bulky; skip the raw echo
    elif len(cmd) == 7 and cmd[:4] == bytes(4) and cmd[4] == 0x20:
        count = cmd[5] | (cmd[6] << 7)
        note = f"BLOCKS ACK bytes-received={count} {who} [{ok}]"
    elif len(cmd) == 15 and cmd[0] == 0x03:
        # Config messages to the uploaded program; the value is a 32-bit int
        # in five 7-bit limbs, little-endian — for color items it's ARGB.
        v = sum(x << (7 * i) for i, x in enumerate(cmd[10:15])) & 0xFFFFFFFF
        note = (f"BLOCKS config {cmd[1]:02x} item={cmd[5]:02x} value=0x{v:08X}"
                f" (#{v & 0xFFFFFF:06X}) {who} [{ok}]")
    elif cmd[:4] == bytes(4):
        note = f"BLOCKS device message {cmd[4:].hex(' ')} {who} [{ok}]"
    else:
        note = f"ROLI UNKNOWN command {cmd.hex(' ')} {who} [{ok}]  <-- investigate"
    return f"{note}  | raw {frame.hex(' ')}"


class BleMidiDecoder:
    """Stateful BLE-MIDI (MIDI over Bluetooth LE 1.0) de-framer for one
    (handle, direction) stream: strips header/timestamp bytes, tracks
    running status and cross-packet SysEx, emits complete MIDI messages."""

    DATA_LEN = {0x8: 2, 0x9: 2, 0xA: 2, 0xB: 2, 0xC: 1, 0xD: 1, 0xE: 2}

    def __init__(self, emit):
        self.emit = emit  # emit(message_bytes)
        self.sysex = None  # bytearray while inside F0..F7
        self.running = None  # last channel-voice status

    def feed_packet(self, payload: bytes):
        if not payload or payload[0] < 0x80:
            return  # not a BLE-MIDI packet
        i = 1  # skip header byte
        n = len(payload)
        while i < n:
            b = payload[i]
            if self.sysex is not None and b < 0x80:
                self.sysex.append(b)
                i += 1
                continue
            if b >= 0x80:  # timestamp byte
                i += 1
                if i >= n:
                    break
                b = payload[i]
            if b >= 0xF8:  # real-time, may interleave anything
                self.emit(bytes([b]))
                i += 1
                continue
            if self.sysex is not None:
                if b == 0xF7:
                    self.sysex.append(0xF7)
                    self.emit(bytes(self.sysex))
                    self.sysex = None
                    i += 1
                    continue
                if b >= 0x80:  # sysex aborted by a new status
                    self.sysex = None
                    # fall through to normal handling of this status byte
            if b == 0xF0:
                self.sysex = bytearray([0xF0])
                i += 1
                continue
            if b >= 0x80:
                status, i = b, i + 1
                if status < 0xF0:
                    self.running = status
                need = self.DATA_LEN.get(status >> 4, {0xF1: 1, 0xF2: 2, 0xF3: 1}.get(status, 0))
            else:
                status = self.running  # running status: b is already data
                if status is None:
                    i += 1
                    continue
                need = self.DATA_LEN[status >> 4]
            data = bytearray()
            while len(data) < need and i < n and payload[i] < 0x80:
                data.append(payload[i])
                i += 1
            if len(data) == need:
                self.emit(bytes([status]) + bytes(data))


def midi_to_text(msg: bytes) -> str:
    st = msg[0]
    if st == 0xF0:
        return parse_roli_sysex(msg)
    kind, ch = st >> 4, (st & 0x0F) + 1
    if kind == 0x9 and msg[2] > 0:
        return f"NoteOn  ch{ch:<2} {note_name(msg[1]):<4} ({msg[1]:3}) vel {msg[2]}"
    if kind == 0x8 or (kind == 0x9 and msg[2] == 0):
        return f"NoteOff ch{ch:<2} {note_name(msg[1]):<4} ({msg[1]:3})"
    if kind == 0xB:
        return f"CC      ch{ch:<2} #{msg[1]} = {msg[2]}"
    if kind == 0xD:
        return f"ChanPressure ch{ch} {msg[1]}"
    if kind == 0xE:
        return f"PitchBend ch{ch} {((msg[2] << 7) | msg[1]) - 8192}"
    return f"MIDI {msg.hex(' ')}"


def open_btsnoop(path: str) -> bytes:
    if path.endswith(".zip"):
        with zipfile.ZipFile(path) as z:
            names = [n for n in z.namelist() if "btsnoop" in n.lower() and n.endswith(".log")]
            if not names:
                sys.exit("no btsnoop_hci.log inside the zip — was the HCI snoop toggle on and Bluetooth restarted?")
            names.sort(key=lambda n: ("last" in n, n))  # prefer the current log over .last
            print(f"# using {names[0]} from {path}", file=sys.stderr)
            return z.read(names[0])
    with open(path, "rb") as f:
        return f.read()


def main():
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    raw = "--raw" in sys.argv
    forced_handle = None
    for i, a in enumerate(sys.argv):
        if a == "--handle":
            forced_handle = int(sys.argv[i + 1], 0)
    if not args:
        sys.exit(__doc__)

    blob = open_btsnoop(args[0])
    if blob[:8] != BTSNOOP_MAGIC:
        sys.exit("not a btsnoop file (bad magic)")
    version, datalink = struct.unpack(">II", blob[8:16])
    if datalink not in (1001, 1002):  # H1 / H4 (Android writes 1002)
        sys.exit(f"unsupported btsnoop datalink {datalink}")

    # ---- pass 1: reassemble L2CAP, collect ATT packets + GATT discovery ----
    att_packets = []  # (t_us, direction, handle, att_pdu)
    reassembly = {}  # (dir, acl_handle) -> [expected_len, bytearray]
    midi_value_handles = set()

    off, first_ts = 16, None
    while off + 24 <= len(blob):
        _olen, ilen, flags, _drops, ts = struct.unpack(">IIIIq", blob[off:off + 24])
        rec = blob[off + 24:off + 24 + ilen]
        off += 24 + ilen
        t_us = ts - BTSNOOP_EPOCH_DELTA_US
        if first_ts is None:
            first_ts = t_us
        direction = "RX" if flags & 1 else "TX"
        if datalink == 1002:
            if not rec or rec[0] != 0x02:  # ACL data only
                continue
            rec = rec[1:]
        if len(rec) < 4:
            continue
        hf, dlen = struct.unpack("<HH", rec[:4])
        acl_handle, pb = hf & 0x0FFF, (hf >> 12) & 3
        body = rec[4:4 + dlen]
        key = (direction, acl_handle)
        if pb == 1:  # continuation fragment
            if key in reassembly:
                reassembly[key][1] += body
        else:  # first fragment
            if len(body) < 4:
                continue
            l2len = struct.unpack("<H", body[:2])[0]
            reassembly[key] = [l2len + 4, bytearray(body)]
        if key in reassembly and len(reassembly[key][1]) >= reassembly[key][0]:
            frame = bytes(reassembly.pop(key)[1])
            l2len, cid = struct.unpack("<HH", frame[:4])
            if cid != 0x0004:  # ATT
                continue
            pdu = frame[4:4 + l2len]
            att_packets.append((t_us - first_ts, direction, pdu))
            # GATT: Read By Type Response with characteristic declarations —
            # value = props(1) value_handle(2) uuid(2|16 LE)
            if pdu and pdu[0] == 0x09 and len(pdu) >= 2:
                each = pdu[1]
                for j in range(2, len(pdu) - each + 1, each):
                    val = pdu[j + 2:j + each]
                    if len(val) == 19 and val[3:19] == MIDI_IO_UUID[::-1]:
                        midi_value_handles.add(struct.unpack("<H", val[1:3])[0])

    # ---- pass 2: pick handles, de-frame, print ----
    writes = {}  # handle -> count of BLE-MIDI-shaped TX writes
    for _t, direction, pdu in att_packets:
        if pdu and pdu[0] in (0x52, 0x12, 0x1B, 0x1D) and len(pdu) >= 4:
            h = struct.unpack("<H", pdu[1:3])[0]
            if pdu[3] >= 0x80:
                writes[h] = writes.get(h, 0) + 1
    if forced_handle is not None:
        handles = {forced_handle}
    elif midi_value_handles:
        handles = midi_value_handles
    else:
        handles = set(writes)
        print(f"# no GATT discovery in log; auto-detected BLE-MIDI-shaped handles: "
              f"{', '.join(f'0x{h:04x} ({c} pkts)' for h, c in sorted(writes.items()))}", file=sys.stderr)
    if not handles:
        sys.exit("no BLE-MIDI traffic found — check the snoop log covered the session")

    stats = {}
    decoders = {}
    for t, direction, pdu in att_packets:
        if not pdu or pdu[0] not in (0x52, 0x12, 0x1B, 0x1D) or len(pdu) < 4:
            continue
        h = struct.unpack("<H", pdu[1:3])[0]
        if h not in handles:
            continue
        payload = pdu[3:]
        if raw:
            print(f"[{t/1e6:9.3f}s {direction} h=0x{h:04x}] raw {payload.hex(' ')}")
        key = (h, direction)
        if key not in decoders:
            def emit(msg, t_ref=[t], d=direction, hh=h):
                line = midi_to_text(msg)
                print(f"[{t_ref[0]/1e6:9.3f}s {d} h=0x{hh:04x}] {line}")
                k = line.split()[0]
                stats[(d, k)] = stats.get((d, k), 0) + 1
            decoders[key] = (BleMidiDecoder(emit), emit)
        dec, emit = decoders[key]
        emit.__defaults__[0][0] = t  # update timestamp seen by emit
        dec.feed_packet(payload)

    print("\n# summary")
    for (d, k), c in sorted(stats.items()):
        print(f"#   {d} {k}: {c}")


if __name__ == "__main__":
    main()
