"use client";
import { useEffect, useRef, useState } from "react";
import { Loader2, Trash2, Upload } from "lucide-react";
import { secondaryButtonClass } from "@/components/dashboard/ui";
import {
  CandidateVideoItem,
  MAX_VIDEO_BYTES,
  deleteMyVideo,
  fetchMyVideos,
  uploadMyVideo,
} from "@/lib/videos";

const MAX_VIDEOS = 5;

/**
 * Candidate video manager: upload, preview, and delete intro/portfolio videos.
 * These are shown to employers inside the chat details panel. Self-contained so
 * it can be dropped into the dashboard without touching its other state.
 */
const CandidateVideos = ({ onChange }: { onChange?: () => void }) => {
  const [videos, setVideos] = useState<CandidateVideoItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let active = true;
    void fetchMyVideos()
      .then((list) => active && setVideos(list))
      .catch(() => {})
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, []);

  const onPick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (inputRef.current) inputRef.current.value = "";
    if (!file) return;

    setError("");
    if (!file.type.startsWith("video/")) {
      setError("Please choose a video file (MP4, WEBM, MOV, or MKV).");
      return;
    }
    if (file.size > MAX_VIDEO_BYTES) {
      setError("Videos must be 50MB or smaller.");
      return;
    }
    if (videos.length >= MAX_VIDEOS) {
      setError(`You can upload up to ${MAX_VIDEOS} videos. Delete one to add another.`);
      return;
    }

    setUploading(true);
    try {
      const created = await uploadMyVideo(file);
      setVideos((prev) => [...prev, created]);
      onChange?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed. Please try again.");
    } finally {
      setUploading(false);
    }
  };

  const onDelete = async (id: string) => {
    setDeletingId(id);
    setError("");
    try {
      await deleteMyVideo(id);
      setVideos((prev) => prev.filter((v) => v.id !== id));
      onChange?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not delete the video.");
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div>
      <p className="text-xs text-muted-foreground">
        Short videos about you or your work. Employers can watch them in the chat. Up to {MAX_VIDEOS}, 50MB each. You have {videos.length}.
      </p>

      <input
        ref={inputRef}
        type="file"
        accept="video/mp4,video/webm,video/quicktime,video/x-matroska"
        onChange={onPick}
        className="hidden"
      />
      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        disabled={uploading || videos.length >= MAX_VIDEOS}
        className={`${secondaryButtonClass} mt-3`}
      >
        {uploading ? (
          <>
            <Loader2 className="animate-spin" size={16} /> Uploading…
          </>
        ) : (
          <>
            <Upload size={16} /> Upload video
          </>
        )}
      </button>

      {error && <p role="alert" className="mt-3 text-sm text-red-700 dark:text-red-300">{error}</p>}

      <div className="mt-4">
        {loading ? (
          <div className="flex justify-center py-6 text-muted-foreground">
            <Loader2 className="animate-spin" size={20} />
          </div>
        ) : videos.length === 0 ? null : (
          <div className="grid gap-4 sm:grid-cols-2">
            {videos.map((video) => (
              <div key={video.id} className="overflow-hidden rounded-xl border border-border">
                <video src={video.url} controls preload="metadata" className="w-full bg-black" />
                <div className="flex items-center justify-between gap-2 px-3 py-2">
                  <span className="truncate text-xs text-muted-foreground">{video.name}</span>
                  <button
                    type="button"
                    onClick={() => onDelete(video.id)}
                    disabled={deletingId === video.id}
                    className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-muted-foreground transition hover:bg-destructive/10 hover:text-destructive disabled:opacity-50"
                    aria-label="Delete video"
                  >
                    {deletingId === video.id ? (
                      <Loader2 className="animate-spin" size={15} />
                    ) : (
                      <Trash2 size={15} />
                    )}
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export default CandidateVideos;
