# Installation

Use Raspberry Pi with Python 3 and Apps2Samsung CLI 3.3.1. No OS upgrade is necessary. For an existing WGT, verify `cd dist && sha256sum -c SHA256SUMS` and `unzip -t MaxDoom001.wgt`.

On TV open Apps and enter 12345 using the numeric remote panel (try Apps settings if needed). Enable Developer Mode; record the old Host PC IP, temporarily set the Pi LAN IP and restart the TV. Set TV_IP to your TV address and A2S to the CLI path.

```sh
"$A2S" install dist/MaxDoom001.wgt --tv "$TV_IP" --samsung-cert --launch --no-browser
```

For rebuilding, clone https://github.com/UstymUkhman/webDOOM.git into third_party/webDOOM and check out d859ca74907f8306c4f17a22e1d38980ea864ecc. Obtain Freedoom 0.13.0 ZIP from its official release, put it in third_party/freedoom and extract there. Run `python3 tools/build.py`. The builder verifies the archive checksum. Upstream compiled engine files must be present as described in build.py.

If Vetro was previously configured with localhost, restore Host PC IP to 127.0.0.1 and restart. Open http://TV_IP:8099/ (replace TV_IP), refresh and enable launcher. Add MaxDoom to Home from Apps if necessary. Do not change VPN configuration.
