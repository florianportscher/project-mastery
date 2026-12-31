import {
  BufferSource,
  BufferTarget,
  EncodedAudioPacketSource,
  EncodedPacketSink,
  Input,
  OGG,
  OggOutputFormat,
  Output,
  WEBM,
} from "mediabunny";

/**
 * A browser's recording as Ogg, the only container with Opus that the
 * transcription model takes: Chrome and Safari record Opus as WebM. The audio
 * itself is copied, not encoded again. Null when it is no such recording.
 */
export async function toOgg(
  recording: Uint8Array,
): Promise<{ audio: Uint8Array; seconds: number } | null> {
  const input = new Input({
    source: new BufferSource(recording),
    formats: [WEBM, OGG],
  });
  try {
    const track = await input.getPrimaryAudioTrack();
    const decoderConfig = await track?.getDecoderConfig();
    if (!track || track.codec !== "opus" || !decoderConfig) return null;

    const target = new BufferTarget();
    const output = new Output({ format: new OggOutputFormat(), target });
    const source = new EncodedAudioPacketSource("opus");
    output.addAudioTrack(source);
    await output.start();
    let seconds = 0;
    for await (const packet of new EncodedPacketSink(track).packets()) {
      await source.add(packet, { decoderConfig });
      seconds = packet.timestamp + packet.duration;
    }
    await output.finalize();
    return seconds > 0 && target.buffer
      ? { audio: new Uint8Array(target.buffer), seconds }
      : null;
  } catch {
    return null;
  } finally {
    input.dispose();
  }
}
