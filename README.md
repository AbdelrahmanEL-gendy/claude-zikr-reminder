# Zikr Reminder for Claude Code

A small glossy island on the edge of your screen that keeps you remembering Allah while you work with Claude. It rests quietly like a notch, and every few minutes it opens into a card with a zikr in Arabic, its transliteration and its meaning, plays a soft chime and reads the zikr aloud.

> سُبْحَانَ اللَّهِ · SubhanAllah: Glory be to Allah

## Download the app

You don't need Claude Code: Zikr Island also runs as a small app of its own, with a moon icon in the taskbar tray (Windows) or menu bar (Mac) to show a zikr now, open the settings, hide the island or quit. It starts with your computer; untick that in the moon menu.

- **Windows:** [Zikr-Island-Setup.exe](https://github.com/AbdelrahmanEL-gendy/claude-zikr-reminder/releases/latest/download/Zikr-Island-Setup.exe). Windows may say "Windows protected your PC": click **More info**, then **Run anyway**.
- **Mac with Apple silicon (M1 and later):** [Zikr-Island-mac-arm64.dmg](https://github.com/AbdelrahmanEL-gendy/claude-zikr-reminder/releases/latest/download/Zikr-Island-mac-arm64.dmg)
- **Mac with Intel:** [Zikr-Island-mac-intel.dmg](https://github.com/AbdelrahmanEL-gendy/claude-zikr-reminder/releases/latest/download/Zikr-Island-mac-intel.dmg)

On a Mac, drag Zikr Island into Applications and open it. The first time, macOS blocks it because the app is not from the App Store: open **System Settings, Privacy & Security**, scroll down and click **Open Anyway**.

## Install in Claude Code

**Claude desktop app:** click **+** next to the message box, choose **Plugins**, then **Add marketplace** and enter:

```
AbdelrahmanEL-gendy/claude-zikr-reminder
```

Then **Add plugin** and pick **zikr-reminder**.

**Claude Code in a terminal:** type this at the prompt, answer `y`, then press Enter:

```
/plugin install zikr-reminder --marketplace AbdelrahmanEL-gendy/claude-zikr-reminder
```

Or from a shell:

```
claude plugin install zikr-reminder --marketplace AbdelrahmanEL-gendy/claude-zikr-reminder
```

The island appears the next time you start a Claude session. The first time, the mod downloads the island for your computer (about 140 MB, once).

## How it works

- The island opens when a Claude Code session starts and closes when the session ends. It floats above other windows, outside Claude.
- **Resting:** a slim pill with a crescent and the time until the next zikr.
- **Reminder:** it opens by itself, plays a soft chime, reads the zikr aloud two seconds later, stays for 15 seconds with a thin line counting down, and settles back. Nothing to press.
- **× on the card:** read it already? Close it and it goes back to the pill.
- **Click the pill:** shows the current zikr; the gear on the card opens the settings.
- **Drag the pill** anywhere. Drop it against any edge and it sticks there as a notch: along the top, on the bottom above the taskbar, or upright on the left or right side. Anywhere else it floats. It remembers the spot, and dropping it near the top centre puts it back in the notch.
- **× on the pill** (on hover): removes the island after asking you to confirm. It comes back the next time you open Claude, or with `/zikr`.
- **Settings:** remind every 5, 10, 15, 30 or 60 minutes; place it at the top, top left, top right, bottom left or bottom right; appearance dark, light or a custom colour (seven presets or any colour); voice on or off; reminders on or off.
- `/zikr` in Claude shows a zikr on the island straight away.

The island never sends anything to the model and never interrupts Claude.

## The adhkar

1. سُبْحَانَ اللَّهِ · SubhanAllah
2. الْحَمْدُ لِلَّهِ · Alhamdulillah
3. اللَّهُ أَكْبَرُ · Allahu Akbar
4. لَا إِلَٰهَ إِلَّا اللَّهُ · La ilaha illallah
5. أَسْتَغْفِرُ اللَّهَ · Astaghfirullah
6. سُبْحَانَ اللَّهِ وَبِحَمْدِهِ · SubhanAllahi wa bihamdihi
7. سُبْحَانَ اللَّهِ الْعَظِيمِ · SubhanAllahil 'Azim
8. لَا حَوْلَ وَلَا قُوَّةَ إِلَّا بِاللَّهِ · La hawla wa la quwwata illa billah
9. اللَّهُمَّ صَلِّ عَلَى سَيِّدِنَا مُحَمَّدٍ · Allahumma salli 'ala sayyidina Muhammad
10. حَسْبُنَا اللَّهُ وَنِعْمَ الْوَكِيلُ · Hasbunallahu wa ni'mal wakil
11. أَسْتَغْفِرُ اللَّهَ · Astaghfirullah
12. لَا إِلَٰهَ إِلَّا أَنْتَ سُبْحَانَكَ إِنِّي كُنْتُ مِنَ الظَّالِمِينَ · La ilaha illa anta subhanaka inni kuntu minaz-zalimin

It goes through them in order and remembers where it stopped.

## What it runs and downloads

- When a Claude Code session starts, the mod (`hooks/register.tsx`) checks for the island app beside the plugin. The first time on a computer it downloads one zip from this repository's GitHub release for the installed version (`zikr-island-<platform>.zip`, about 140 MB) with the system's own `curl`, unpacks it next to the plugin and starts it. GitHub serves the file from `github.com` and its download hosts.
- If that download is not available (for example on Linux), it falls back to `npm install` in the `overlay` folder, which fetches Electron from the npm registry.
- `/zikr` asks the running island to show a zikr now.
- The island plays the bundled sounds in `sounds/` and saves its own settings (interval, position, colour, voice) on your computer.
- Nothing is sent to Claude, to the model, or to any server. The plugin collects no personal data.

## Requirements

Claude Code on your own computer: the Claude desktop app or the terminal version, on Windows or macOS. Nothing else to install: the mod downloads the ready-to-run island with the system's own tools. On Linux, or if the download is unavailable, it falls back to installing it with Node.js.

## Voice recordings

The clips live in `sounds/01.mp3` to `sounds/12.mp3`, in the order of the list above, and `sounds/chime.mp3` plays before each one. A zikr without a clip stays silent.

To record your own: read the twelve adhkar in order into one file with about two seconds of silence between each, then run:

```
python tools/split_recording.py "path/to/recording.m4a"
```

It cuts the file at the pauses, levels the volume and writes the twelve clips. It needs ffmpeg and Python.

## Releases

`.github/workflows/release.yml` builds the island for Windows (x64) and macOS (Apple silicon and Intel) whenever a version tag is pushed, and attaches the zips to that release. The tag must match `version` in `.claude-plugin/plugin.json` (`v0.4.0` for `0.4.0`), and `repository` there must point at this repository, because that is where the mod downloads from.

## License

MIT
