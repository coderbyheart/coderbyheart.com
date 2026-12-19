---
title: Voice dictation in every app on KDE with open-weight LLMs on Melious.ai
subtitle: snippets
abstract: >-
  A hotkey, a microphone, and two API calls: this is how my speech-to-text
  setup types into any window on KDE Plasma on Wayland.
date: 2026-12-19T23:00:00+01:00
---

> **tl;dr** A KDE global shortcut runs a shell script. The first press starts
> recording with SoX, the second press stops it. The script sends the WAV file
> to an OpenAI-compatible Whisper endpoint (`faster-whisper-large-v3` on
> [Melious](https://melious.ai/)) with my custom dictionary as a glossary.
> Then a chat model fixes
> punctuation, homophones, and misheard dictionary terms. Finally `ydotool`
> types the result into the focused window. If the cleanup fails, or returns
> more than twice the input, the raw transcript gets typed instead. Three
> details make it work: `PULSE_LATENCY_MSEC=10`, or SoX misses the first two
> seconds; a root `ydotoold` daemon, because Wayland doesn't let one app type
> into another; and a config file for the API key, because hotkeys don't read
> your shell config. The source is
> [in this Gist](https://gist.github.com/coderbyheart/8590e59fead113936f0f2e4922604205).

I want to press a key, talk, and have the words appear wherever my cursor is:
in the browser, in the terminal, in my editor. macOS and Windows ship this out
of the box. On Linux, voice input usually comes in two flavors: a plugin that
only works inside one application, or a complete local speech stack. The first
is too narrow for me. The second wants a GPU, and my laptop doesn't have one
worth mentioning. What I _do_ have is an account with
Melious, which provides an LLM gateway that serves Whisper models _and_
chat models behind one OpenAI-compatible API.

So my setup is the smallest thing that does the job:

![Flow diagram: a KDE hotkey starts and stops a SoX recording with PULSE_LATENCY_MSEC=10. The WAV file goes to Whisper (faster-whisper-large-v3, with a glossary from dictate.terms) and then to an LLM cleanup pass that fixes punctuation, homophones, and dictionary near-misses; both run on Melious behind one OpenAI-compatible API. ydotool then types the text into the focused window. A dashed fallback line skips the cleanup and types the raw transcript if the cleanup fails or returns more than twice the input. Below the pipeline: dictate.conf holds the API key, models, and socket path; dictate-tray polls the pid files and shows red while recording and orange while transcribing; ydotoold is a root daemon that writes to /dev/uinput for ydotool.](../media/dictate-architecture.svg)

One shell script, one config file, one systemd unit, and an optional tray
icon. All of it is glue between tools that already exist, and I like it that
way: I can inspect every part, and I can replace every part on its own.

## The pieces

1. _[SoX](https://sourceforge.net/projects/sox/)_ records the microphone
   through the PulseAudio compatibility layer of
   [PipeWire](https://pipewire.org/).
1. Melious gets
   called twice: `POST /v1/audio/transcriptions` with
   [`faster-whisper-large-v3`](https://github.com/SYSTRAN/faster-whisper)
   turns speech into text, and `POST /v1/chat/completions` with a fast chat
   model cleans up the raw transcript.
1. _[ydotool](https://github.com/ReimuNotMoe/ydotool)_ types the result into
   the focused window.
1. _[jq](https://jqlang.org/), curl, and notify-send_ do the plumbing.
1. _Python with [libayatana-appindicator](https://github.com/AyatanaIndicators/libayatana-appindicator)_
   draws an optional tray icon.

## The recorder needs a 10 ms latency

The script records like this:

```bash
PULSE_LATENCY_MSEC=10 sox -t pulseaudio default -r 16000 -c 1 -b 16 /tmp/rec.wav
```

That environment variable is not optional. The PulseAudio driver in SoX uses
the _simple_ API, and against pipewire-pulse it ends up with a default latency
of roughly two seconds. The stream doesn't deliver a single sample until that
buffer is full, so the first two seconds of what you say are not clipped—they
are _never recorded_. libpulse reads `PULSE_LATENCY_MSEC` when it creates the
stream. These are the timings on my machine
([Arch Linux](https://archlinux.org/) with PipeWire), each for a command that
records exactly one second of audio (`trim 0 1`):

```text
                                  total     recording   dead time
default latency, cold source      2.912 s   1.000 s     1.912 s
default latency, warm source      2.860 s   1.000 s     1.860 s
PULSE_LATENCY_MSEC=10             1.074 s   1.000 s     0.074 s
```

A warm source waits just as long, so this is not the device waking up. With
the variable set, the dead time drops from about two seconds to 74 ms. If your
dictation eats the beginning of your sentences, this is almost certainly the
reason, no matter which tool does the recording.

For the same reason the script records everything and leaves the quiet at the
start to Whisper. The `silence` effect in SoX looks like a smart start gate,
but `silence 1 0.1 1%` only starts writing after it has heard 0.1 s above 1%
amplitude, and it _discards that audio too_.

## Wayland doesn't let you type into other windows

Under Wayland's security model one client
can't type into another client's window. The sanctioned way around that is
`ydotool`, which drives the kernel's
[`uinput`](https://www.kernel.org/doc/html/latest/input/uinput.html) device
directly. `/dev/uinput` is only writable by root, so `ydotool` needs a small
daemon (`ydotoold`) running as root. The Arch package ships no systemd unit
for it, so this is the one I use:

```ini
# /etc/systemd/system/ydotoold.service
[Unit]
Description=ydotoold - virtual input daemon for ydotool
After=local-fs.target

[Service]
Type=simple
ExecStart=/usr/bin/ydotoold --socket-path /run/ydotoold.socket --socket-own 1000:1000
Restart=on-failure

[Install]
WantedBy=multi-user.target
```

`--socket-own 1000:1000` is your `uid:gid`. By default the socket belongs to
root only, and the client looks for it in `$XDG_RUNTIME_DIR` unless you tell
it otherwise. So tell it otherwise:

```bash
export YDOTOOL_SOCKET=/run/ydotoold.socket
```

Then run `sudo systemctl enable --now ydotoold` and test with
`ydotool type "hi"` in any text field. Your distribution may already ship a
unit; the `--socket-own` trick works everywhere, because it is a `ydotoold`
flag and not a distribution feature.

## Hotkeys don't read your shell config

A custom shortcut in KDE runs your command in an environment that Plasma
spawns. Your `.zshrc` is not read. A script that expects `MELIOUS_API_KEY` to
be exported there works beautifully in a terminal and fails mysteriously from
the hotkey.

I don't want the script to depend on my shell, so it reads everything it needs
from its own config file, including the API key and the `YDOTOOL_SOCKET` from
above:

```bash
# ~/.config/dictate.conf
API_BASE="https://api.melious.ai/v1"
STT_MODEL="faster-whisper-large-v3"
LLM_MODEL="deepseek-v4.1-flash-1214"         # any chat model
LANGUAGE="auto"
MIC_DEVICE="default"
MELIOUS_API_KEY="sk-…"                        # not in .zshrc; the script owns it
export YDOTOOL_SOCKET="/run/ydotoold.socket"
```

Since this file holds a secret, run `chmod 600 ~/.config/dictate.conf`.

## The script

The script, `dictate`, is in
[the Gist](https://gist.github.com/coderbyheart/8590e59fead113936f0f2e4922604205)
together with the config file, the dictionary, the systemd unit, and the tray
helper. Press the hotkey to start recording,
press it again to stop. Then the script

1. stops SoX with `SIGINT`, so it finalizes the WAV file,
1. sends the audio to the transcription endpoint, with the dictionary as a
   glossary,
1. sends the transcript to the chat endpoint for cleanup,
1. checks that the cleaned text isn't more than twice as long as the raw
   transcript, which catches the chat model answering the dictation instead of
   cleaning it up, and
1. types the result with `ydotool`. If that fails, it puts the text on the
   clipboard with `wl-copy`, and if that fails too, it saves it to a file.

Two design decisions matter to me here:

1. _failures are visible_: `curl -w '\n%{http_code}'` appends the HTTP status
   to every API response, so an error never gets typed into my editor as if
   it were text.
1. _input is never lost_: if the cleanup call fails, the script types the raw
   transcript instead. A flaky network moment should not eat what I said.

Save `dictate` as `~/.local/bin/dictate`, make it executable with `chmod +x`, and bind
it in **System Settings → Shortcuts → Add → Command**
(`/home/you/.local/bin/dictate`). Any global shortcut works; the same key
starts and stops the recording.

The script uses the `trim` filter of [jq](https://jqlang.org/), which needs
jq 1.7 or newer.

## A custom dictionary that needs no maintenance

Whisper mangles exactly the words I use most: product names, project names,
jargon. Left alone, it writes the name of the gateway this setup runs on as
_Medius_ or _mallious_, depending on the wind. So the script reads a
dictionary file with one term per line:

```text
# ~/.config/dictate.terms
Melious
Melious.ai
```

The script sends these terms with every transcription request in Whisper's
[`prompt` field](https://platform.openai.com/docs/api-reference/audio/createTranscription).
That glossary nudges recognition toward my words at the source, but it can
still produce near-misses like _Mbellius.ai_. So the cleanup pass gets the
dictionary too, with this instruction:

```text
When the dictation contains a word or phrase that closely resembles one of
these dictionary terms — misspelled, misheard, split apart, or run together
(e.g. Mbellius → Melious, mbellius dot a i → Melious.ai) — replace it with the
exact dictionary spelling. Only replace close matches; never rewrite other
words.
```

The dictionary only holds the correct spellings, never the misspellings.
Near-misses are endless, and I don't want to maintain a list of them. The
glossary biases the recognition, the LLM does the fuzzy matching, and the
dictionary stays short file that doesn't go stale.

## A tray icon tells me whether I'm still recording

I wanted a visual indicator when I am recording. KDE Plasma speaks
[StatusNotifierItem](https://www.freedesktop.org/wiki/Specifications/StatusNotifierItem/),
and `libayatana-appindicator` (already installed if you run any GTK tray app)
lets a small Python helper join in. `dictate-tray` polls the pid files of
the script every 250 ms and shows a red dot while I'm recording and an orange
one while the script transcribes. Its menu has a _Cancel recording_ entry.

Save it as `~/.local/bin/dictate-tray` and make it executable. The script
starts it when recording and processing begin (one instance at a time,
tracked in a pid file), and the icon disappears about a second after the
pipeline goes idle.

## You, too, can now speak to type in KDE

The whole stack is deliberately dumb glue: a hotkey, a WAV file, two HTTP
calls, and a synthetic keyboard. None of it is tied to a window, a protocol,
or an application. Press, speak, press—and the words are where my cursor was.
