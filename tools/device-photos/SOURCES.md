# Device photos

Product photos used to build the pixel-relief figures on the home page. Each one is a
manufacturer's or shop's own product shot, kept here as the input to
`tools/make_device_photos.py`, which cuts the device out of its background and writes
`assets/devices/<id>.webp`. The photos belong to the makers and shops below and are used
only to show which board each flasher is for.

| File | Board | Source |
|---|---|---|
| `rubberless-ducky.jpg` | Hak5 USB Rubber Ducky Mk II | habr.com article photo (board + case on white) |
| `esp-s3-key.jpg` | ESP32-S3 USB key (clear case) | the vendor photo already in `esp-s3-key/hardware.jpg` |
| `watch-badusb.jpg` | Waveshare ESP32-S3-Touch-AMOLED-2.06 | waveshare.com product gallery |
| `esp32-s3-devkitc.png` | Espressif ESP32-S3-DevKitC-1 | espressif.com dev-board page (transparent PNG) |
| `esp32-p4-hub-keylogger.jpg` | Spotpear ESP32-P4-MINI-B-M-EXT | spotpear.com product gallery |

To refresh the figures after replacing any photo here:

    python tools/make_device_photos.py            # rewrites assets/devices/*.webp
    python tools/make_device_photos.py --sheet check.png   # also writes a contact sheet to eyeball the cut-outs
