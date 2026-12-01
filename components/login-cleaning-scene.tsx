"use client";

import { useEffect, useRef } from "react";
import styles from "./auth-experience.module.css";

export function LoginCleaningScene() {
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let visible = false;
    const updatePlayback = () => {
      if (!visible || document.hidden || motion.matches) {
        video.pause();
        return;
      }
      if (!video.ended && !video.error) {
        // Autoplay can be blocked. The poster stays visible until playing fires.
        void video.play().catch(() => {});
      }
    };

    const observer = new IntersectionObserver(
      ([entry]) => {
        visible = entry.intersectionRatio >= 0.25;
        updatePlayback();
      },
      { threshold: 0.25 },
    );
    observer.observe(video);
    motion.addEventListener("change", updatePlayback);
    document.addEventListener("visibilitychange", updatePlayback);
    return () => {
      observer.disconnect();
      motion.removeEventListener("change", updatePlayback);
      document.removeEventListener("visibilitychange", updatePlayback);
      video.pause();
    };
  }, []);

  return (
    <div className={styles.scene} aria-hidden="true" data-cleaning-scene>
      <div className={`${styles.sceneArtwork} ${styles.vacuumScene}`}>
        <video
          ref={videoRef}
          className={styles.vacuumVideo}
          width={720}
          height={400}
          preload="none"
          playsInline
          muted
          disablePictureInPicture
          disableRemotePlayback
          tabIndex={-1}
          onPlaying={(event) => { event.currentTarget.dataset.playing = "true"; }}
          onError={(event) => { delete event.currentTarget.dataset.playing; }}
        >
          <source src="/images/cleaner/login/vacuum.webm" type="video/webm" />
          <source src="/images/cleaner/login/vacuum.mp4" type="video/mp4" />
        </video>
      </div>
    </div>
  );
}
