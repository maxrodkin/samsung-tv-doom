# Troubleshooting and history

- Headless DeepSeek Harness: Node 20 and missing API key prevented startup. Use Node 24 and load your own API key securely; never commit it. The agent stopped during documentation but produced a working build.
- SDB unreachable: temporarily use Pi IP in Developer Mode and reboot. TV store port 8077 refused connections; direct CLI installation worked.
- 1.0.0: arrows worked but OK did not fire. 1.0.1 mapped OK to mouse fire.
- 1.0.2: door use fixed with a 250 ms Space pulse on Play/Pause. Update hung around 21–29%; uninstall then install fixed it. Uninstall can erase saves: `"$A2S" uninstall MaxDoom001.MaxDoom001 --tv "$TV_IP"`.
- 1.0.3: CH−/CH+ strafe added; tested on TV.
- Vetro launcher state unknown / no root agent connected: restore localhost Developer Mode host and reboot. From Pi check `curl http://$TV_IP:8099/status`; agent.connected must be true and agent.uid 0. Enable launcher in Vetro panel. TIZY and MaxDoom coexist; VPN was not modified.
- No MIDI music: current SDL mixer build lacks MIDI synthesis.
