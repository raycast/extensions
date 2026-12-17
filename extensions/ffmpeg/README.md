# FFmpeg

Fast media analysis and manipulation using FFmpeg.

Select files in Finder, then run the command to see their info. Audio files also get:

- **Measure Loudness**: integrated LUFS, loudness range, true peak and sample peak (EBU R128)
- **Normalize to LUFS…**: loudness normalization to a LUFS target with a true-peak ceiling
- **Normalize to dB…**: peak normalization to a sample-peak or true-peak target
- **Trim Silence…**: at the start and/or end
- **Waveform or spectrogram preview** (Display Setting → Audio Preview)

Processing actions write a new file next to the original, in the same format.

![ffmpeg](./metadata/ffmpeg-1.png)