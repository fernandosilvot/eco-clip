import type { Talk } from "@/lib/demo";
import ClipPlayer from "./ClipPlayer";
import { clipDownloadHref, clipSrc } from "@/lib/media";

/** Clip vertical: el MP4 renderizado si existe (`file` o `fileKey`); si no, la vista previa interactiva. */
export default function ClipVideo({ talk, clipId }: { talk: Talk; clipId: string }) {
  const clip = talk.clips.find((c) => c.id === clipId);
  const src = clip && clipSrc(clip);
  if (!clip || !src) return <ClipPlayer talk={talk} clipId={clipId} />;
  return (
    <div className="player">
      <video className="vertical-mp4" src={`${src}#t=1`} controls playsInline preload="metadata" aria-label={`Clip vertical: ${clip.title}`} />
      <div className="controls">
        <a href={clipDownloadHref(src)} download className="download">
          Descargar MP4 9:16
        </a>
        <span className="time">{(clip.end - clip.start).toFixed(0)} s</span>
      </div>
    </div>
  );
}
