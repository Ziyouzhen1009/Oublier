import { motion } from "motion/react";

interface IconProps {
  size?: number;
  className?: string;
}

/**
 * Hand-drawn three-stroke menu icon (≡) inspired directly by the user's sketch.
 */
export function SketchMenuIcon({
  size = 20,
  expanded = false,
  className = "",
}: IconProps & { expanded?: boolean }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <motion.path
        d="M4.2 6.8C8.6 6.2 14.5 5.9 19.6 6.5"
        stroke="currentColor"
        strokeWidth="2.15"
        strokeLinecap="round"
        animate={{
          rotate: expanded ? 12 : 0,
          y: expanded ? 1.5 : 0,
        }}
        transition={{ type: "spring", stiffness: 420, damping: 26 }}
      />
      <motion.path
        d="M4.6 12.1C9.4 11.7 14.8 11.4 19.2 12.2"
        stroke="currentColor"
        strokeWidth="2.15"
        strokeLinecap="round"
        animate={{
          x: expanded ? 2 : 0,
          opacity: expanded ? 0.85 : 1,
        }}
        transition={{ type: "spring", stiffness: 420, damping: 26 }}
      />
      <motion.path
        d="M4.3 17.6C8.9 17.1 14.3 16.7 19.4 17.3"
        stroke="currentColor"
        strokeWidth="2.15"
        strokeLinecap="round"
        animate={{
          rotate: expanded ? -10 : 0,
          y: expanded ? -1.5 : 0,
        }}
        transition={{ type: "spring", stiffness: 420, damping: 26 }}
      />
    </svg>
  );
}

export function SketchPinIcon({ size = 16, className = "" }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path
        d="M9.4 4.8C11.9 4.5 14.9 4.9 16.4 6.2C16.9 7.6 15.8 10.2 14.5 11.8C15.9 12.6 17.2 13.7 17.5 14.6C14.1 14.9 10.3 14.5 6.8 13.6C7.5 12.2 8.7 11.2 9.9 10.6C9.5 8.5 9.1 6.4 9.4 4.8Z"
        stroke="currentColor"
        strokeWidth="1.95"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M11.6 14.4C11.1 16.8 10.6 18.8 10.1 20.6"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function SketchMinusIcon({ size = 16, className = "" }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path
        d="M5.2 12.4C9.5 11.6 14.6 11.7 19.1 12.2"
        stroke="currentColor"
        strokeWidth="2.15"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function SketchMaximizeIcon({ size = 16, className = "" }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path
        d="M6.4 5.8C9.8 5.4 13.9 5.3 17.6 5.9"
        stroke="currentColor"
        strokeWidth="1.95"
        strokeLinecap="round"
      />
      <path
        d="M12.6 6.2C11.9 10.1 11.2 14.2 10.4 18.4"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <path
        d="M7.6 15.1C8.6 16.4 9.6 17.7 10.3 18.8C11.9 17.7 13.5 16.4 15.1 15.1"
        stroke="currentColor"
        strokeWidth="1.95"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function SketchRestoreIcon({ size = 16, className = "" }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path
        d="M6.4 18.3C9.8 18.7 14.1 18.6 17.6 18.1"
        stroke="currentColor"
        strokeWidth="1.95"
        strokeLinecap="round"
      />
      <path
        d="M11.6 17.6C12.2 13.8 12.8 9.9 13.4 5.8"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <path
        d="M9.1 9.2C10.5 7.9 12.1 6.7 13.4 5.5C14.6 6.9 15.6 8.3 16.6 9.6"
        stroke="currentColor"
        strokeWidth="1.95"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function SketchCloseIcon({ size = 16, className = "" }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path
        d="M6.4 6.2C10.1 10.3 13.9 14.2 17.8 17.9"
        stroke="currentColor"
        strokeWidth="2.1"
        strokeLinecap="round"
      />
      <path
        d="M17.6 5.9C13.8 9.8 10.2 13.9 6.3 18.1"
        stroke="currentColor"
        strokeWidth="2.1"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function SketchBackIcon({ size = 16, className = "" }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path
        d="M14.8 5.6C12.2 8.1 9.8 10.2 7.8 12.1C9.9 14.2 12.4 16.4 15.1 18.6"
        stroke="currentColor"
        strokeWidth="2.1"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function SketchFolderIcon({ size = 16, className = "" }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path
        d="M3.8 7.5C3.6 6.2 4.6 5.4 6 5.5L9.4 5.6C10.3 5.7 11 6.5 11.6 7.4L18.4 7.3C19.8 7.3 20.6 8.3 20.5 9.7L19.9 16.8C19.8 18.1 18.8 18.9 17.4 18.9L6.4 19.1C4.9 19.1 4.1 18.2 4 16.8L3.8 7.5Z"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M4.5 10.1C9.4 9.7 14.6 9.6 19.8 9.9"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        opacity="0.7"
      />
    </svg>
  );
}

/**
 * Miniature version of the signature hand-drawn double-outlined hatched Play Triangle
 * for ControlIsland's play orb & CinemaStage center pulse!
 */
export function SketchPlayMiniIcon({
  size = 24,
  className = "",
}: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      {/* Delicate diagonal hand-drawn hatching lines inside the play button */}
      <path d="M10.4 13.4 L13.8 9.4" stroke="currentColor" strokeWidth="1.45" strokeLinecap="round" opacity="0.75" />
      <path d="M10.2 18.4 L17.6 11.2" stroke="currentColor" strokeWidth="1.45" strokeLinecap="round" opacity="0.82" />
      <path d="M10.6 22.8 L21.2 13.6" stroke="currentColor" strokeWidth="1.45" strokeLinecap="round" opacity="0.82" />
      <path d="M15.4 22.4 L23.6 16.2" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" opacity="0.78" />

      {/* Primary loose fountain-pen contour */}
      <path
        d="M8.8 6.4 C8.4 12.6 8.3 19.4 8.9 25.4 C9.1 26.6 10.1 26.9 11.3 26.2 C16.6 23.1 21.8 20.1 26.4 17.1 C27.5 16.4 27.5 15.3 26.3 14.6 C21.2 11.6 15.6 8.6 10.4 5.8 C9.2 5.2 8.8 5.6 8.8 6.4 Z"
        stroke="currentColor"
        strokeWidth="2.1"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* Secondary over-sketched loose accent line */}
      <path
        d="M9.6 5.2 C9.2 11.8 8.9 18.8 8.5 24.6 C8.4 25.4 9.3 25.6 10.4 25.1 C16.4 22.2 22.2 19.1 27.1 16.2"
        stroke="currentColor"
        strokeWidth="1.35"
        strokeLinecap="round"
        opacity="0.72"
      />
    </svg>
  );
}

/**
 * Hand-drawn double-bar Pause icon with subtle hatching texture.
 */
export function SketchPauseIcon({
  size = 22,
  className = "",
}: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 28 28" fill="none" className={className} aria-hidden="true">
      {/* Left hand-drawn bar */}
      <path
        d="M7.8 6.4 C7.4 11.5 7.5 16.8 7.9 21.7 C9.1 22.1 10.6 22 11.6 21.6 C11.9 16.5 11.8 11.4 11.4 6.3 C10.3 5.9 8.8 6 7.8 6.4 Z"
        stroke="currentColor"
        strokeWidth="1.95"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M8.6 10.6 L10.9 8.6 M8.5 15.2 L11 13.1 M8.7 19.6 L11.1 17.6"
        stroke="currentColor"
        strokeWidth="1.3"
        strokeLinecap="round"
        opacity="0.72"
      />
      {/* Right hand-drawn bar */}
      <path
        d="M16.4 6.2 C16.1 11.4 16.2 16.7 16.6 21.8 C17.8 22.1 19.3 22 20.3 21.5 C20.6 16.4 20.4 11.2 20 6.2 C18.8 5.8 17.4 5.9 16.4 6.2 Z"
        stroke="currentColor"
        strokeWidth="1.95"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M17.2 10.4 L19.5 8.4 M17.1 15 L19.6 12.9 M17.3 19.4 L19.7 17.4"
        stroke="currentColor"
        strokeWidth="1.3"
        strokeLinecap="round"
        opacity="0.72"
      />
    </svg>
  );
}

export function SketchSkipBackIcon({ size = 17, className = "" }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path
        d="M6.4 6.2 C6.1 10.1 6.2 14.1 6.6 18.1"
        stroke="currentColor"
        strokeWidth="2.1"
        strokeLinecap="round"
      />
      <path
        d="M17.8 6.4 C14.4 8.4 11.4 10.2 8.7 11.9 C11.5 13.8 14.5 15.6 17.9 17.7 C18.2 13.8 18.1 10.1 17.8 6.4 Z"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path d="M13.2 11.8 L16.5 9.6 M14.2 14.5 L16.8 12.8" stroke="currentColor" strokeWidth="1.25" strokeLinecap="round" opacity="0.65" />
    </svg>
  );
}

export function SketchSkipForwardIcon({ size = 17, className = "" }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path
        d="M17.6 6.2 C17.9 10.1 17.8 14.1 17.4 18.1"
        stroke="currentColor"
        strokeWidth="2.1"
        strokeLinecap="round"
      />
      <path
        d="M6.2 6.4 C9.6 8.4 12.6 10.2 15.3 11.9 C12.5 13.8 9.5 15.6 6.1 17.7 C5.8 13.8 5.9 10.1 6.2 6.4 Z"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path d="M7.5 12.6 L10.8 9.8 M8.2 15.1 L12.2 12.1" stroke="currentColor" strokeWidth="1.25" strokeLinecap="round" opacity="0.65" />
    </svg>
  );
}

export function SketchRewind10Icon({ size = 17, className = "" }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path
        d="M7.4 7.6 C9.1 5.9 11.4 5.1 13.8 5.4 C17.4 5.9 19.7 9.1 19.3 12.8 C18.9 16.5 15.8 19.1 12.1 19 C8.8 18.9 6.2 16.7 5.5 13.7"
        stroke="currentColor"
        strokeWidth="1.95"
        strokeLinecap="round"
      />
      <path
        d="M6.2 4.6 L6.5 8.5 L10.3 8.1"
        stroke="currentColor"
        strokeWidth="1.95"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function SketchForward10Icon({ size = 17, className = "" }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path
        d="M16.6 7.6 C14.9 5.9 12.6 5.1 10.2 5.4 C6.6 5.9 4.3 9.1 4.7 12.8 C5.1 16.5 8.2 19.1 11.9 19 C15.2 18.9 17.8 16.7 18.5 13.7"
        stroke="currentColor"
        strokeWidth="1.95"
        strokeLinecap="round"
      />
      <path
        d="M17.8 4.6 L17.5 8.5 L13.7 8.1"
        stroke="currentColor"
        strokeWidth="1.95"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function SketchVolumeIcon({
  size = 18,
  level = "high",
  className = "",
}: IconProps & { level: "mute" | "low" | "high" }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path
        d="M4.2 9.8 L7.6 9.5 L12.4 5.8 C12.8 9.9 12.7 14.2 12.4 18.3 L7.6 14.7 L4.3 14.4 C3.9 12.8 3.9 11.2 4.2 9.8 Z"
        stroke="currentColor"
        strokeWidth="1.85"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {level === "mute" ? (
        <>
          <path d="M15.8 9.6 L20.1 14.3" stroke="currentColor" strokeWidth="1.95" strokeLinecap="round" />
          <path d="M20.2 9.5 L15.7 14.4" stroke="currentColor" strokeWidth="1.95" strokeLinecap="round" />
        </>
      ) : (
        <>
          <path
            d="M15.6 9.4 C16.9 10.8 16.9 13.2 15.5 14.7"
            stroke="currentColor"
            strokeWidth="1.85"
            strokeLinecap="round"
          />
          {level === "high" && (
            <path
              d="M18.3 7.2 C20.4 9.8 20.4 14.2 18.2 16.9"
              stroke="currentColor"
              strokeWidth="1.85"
              strokeLinecap="round"
            />
          )}
        </>
      )}
    </svg>
  );
}

export function SketchRepeatIcon({ size = 16, one = false, className = "" }: IconProps & { one?: boolean }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path
        d="M5.4 11.2 C5.3 8.2 7.2 6.8 10.4 6.8 L18.2 6.9"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
      />
      <path
        d="M15.6 4.4 L18.7 6.9 L15.7 9.4"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M18.6 12.8 C18.7 15.8 16.8 17.2 13.6 17.2 L5.8 17.1"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
      />
      <path
        d="M8.4 14.6 L5.3 17.1 L8.3 19.6"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {one && (
        <path
          d="M11.6 10.2 L12.6 9.4 L12.5 14.6"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}
    </svg>
  );
}

export function SketchShuffleIcon({ size = 16, className = "" }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path
        d="M4.6 7.4 C8.2 7.3 10.4 9.8 12.2 12.2 C13.9 14.5 15.8 16.6 19.2 16.6"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
      />
      <path
        d="M4.6 16.8 C8.2 16.7 10.4 14.2 12.2 11.8 C13.9 9.5 15.8 7.4 19.2 7.4"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
      />
      <path
        d="M16.6 5.2 L19.5 7.4 L16.7 9.7"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M16.6 14.3 L19.5 16.6 L16.7 18.8"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function SketchPlaylistIcon({ size = 17, className = "" }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path d="M4.4 7.2 C8.8 6.8 13.8 6.7 18.4 7.1" stroke="currentColor" strokeWidth="1.95" strokeLinecap="round" />
      <path d="M4.6 12.2 C8.5 11.9 11.8 11.8 14.8 12.1" stroke="currentColor" strokeWidth="1.95" strokeLinecap="round" />
      <path d="M4.5 17.2 C7.8 16.9 10.6 16.8 12.8 17.1" stroke="currentColor" strokeWidth="1.95" strokeLinecap="round" />
      <path
        d="M16.2 13.2 C16.1 15.2 16.1 17.1 16.3 18.9 C17.9 17.9 19.4 17 20.8 16.1 C19.4 15.1 17.8 14.1 16.2 13.2 Z"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function SketchFullscreenIcon({ size = 16, exit = false, className = "" }: IconProps & { exit?: boolean }) {
  if (exit) {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
        <path d="M4.8 9.2 L9.2 9.1 L9.3 4.8" stroke="currentColor" strokeWidth="1.95" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M19.2 9.2 L14.8 9.1 L14.7 4.8" stroke="currentColor" strokeWidth="1.95" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M4.8 14.8 L9.2 14.9 L9.3 19.2" stroke="currentColor" strokeWidth="1.95" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M19.2 14.8 L14.8 14.9 L14.7 19.2" stroke="currentColor" strokeWidth="1.95" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  }
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path d="M5.2 9.4 L5.3 5.2 L9.5 5.1" stroke="currentColor" strokeWidth="1.95" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M18.8 9.4 L18.7 5.2 L14.5 5.1" stroke="currentColor" strokeWidth="1.95" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M5.2 14.6 L5.3 18.8 L9.5 18.9" stroke="currentColor" strokeWidth="1.95" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M18.8 14.6 L18.7 18.8 L14.5 18.9" stroke="currentColor" strokeWidth="1.95" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function SketchSpeedIcon({ size = 15, className = "" }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path
        d="M5.2 16.4 C4.7 11.4 8.2 6.8 12.6 6.6 C17.1 6.4 19.9 10.6 19.2 16.2"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
      />
      <path d="M12.2 15.8 L15.8 10.6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      <circle cx="12.1" cy="15.8" r="1.4" fill="currentColor" />
    </svg>
  );
}

export function SketchFilmIcon({ size = 13, className = "" }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <rect x="4" y="5.5" width="16" height="13" rx="2.5" stroke="currentColor" strokeWidth="1.85" />
      <path d="M10.4 9.4 L15.2 12 L10.4 14.6 Z" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
    </svg>
  );
}

export function SketchNoteIcon({ size = 13, className = "" }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path
        d="M10.2 16.8 V7.2 L18.4 5.4 V14.8"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="7.8" cy="17.2" r="2.4" stroke="currentColor" strokeWidth="1.8" />
      <circle cx="16.1" cy="15.4" r="2.4" stroke="currentColor" strokeWidth="1.8" />
    </svg>
  );
}

export function SketchDiscIcon({ size = 28, className = "" }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none" className={className} aria-hidden="true">
      <path
        d="M16.2 4.4 C22.9 4.2 27.8 9.4 27.6 16.1 C27.4 22.8 22.3 27.7 15.7 27.6 C9.1 27.4 4.3 22.4 4.4 15.8 C4.6 9.3 9.7 4.6 16.2 4.4 Z"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
      />
      <path
        d="M11.6 10.6 C14.1 8.8 17.6 8.8 20.1 10.7"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        opacity="0.6"
      />
      <circle cx="16" cy="16" r="3.2" stroke="currentColor" strokeWidth="1.8" />
    </svg>
  );
}

/**
 * Subtitle & Lyrics hand-drawn icons, followed by the signature
 * monochrome double-outlined Play Triangle with diagonal pen hatching.
 */
export function SketchSubtitleIcon({ size = 17, className = "" }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path
        d="M3.8 6.4 C3.6 9.8 3.7 13.8 4 17.4 C4.2 18.6 5.2 19.2 6.6 19.1 C10.4 18.9 14.2 19.1 17.8 18.9 C19.2 18.8 20.1 18 20.2 16.7 C20.4 13.3 20.3 9.7 20 6.3 C19.8 5.2 18.9 4.7 17.5 4.8 C13.6 5 9.8 4.8 6.1 5 C4.8 5.1 3.9 5.5 3.8 6.4 Z"
        stroke="currentColor"
        strokeWidth="1.85"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M7.2 12.6 C9.1 12.4 10.6 12.5 12.1 12.6"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
      <path
        d="M14.7 12.5 C15.6 12.4 16.3 12.5 17 12.6"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
      <path
        d="M7.3 15.6 C8.4 15.5 9.4 15.5 10.4 15.6"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
      <path
        d="M12.7 15.5 C14.3 15.4 15.7 15.5 17.1 15.6"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function SketchCheckIcon({ size = 14, className = "" }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path
        d="M5.2 12.6 C7.1 14.5 8.8 16.3 10.3 17.9 C12.8 13.9 15.7 9.9 19.1 6.2"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function SketchLyricsIcon({ size = 17, className = "" }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path
        d="M5.6 6.2 C9.2 5.9 13.4 6 17.2 6.3"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
      />
      <path
        d="M5.5 11.4 C8.8 11.2 11.8 11.3 14.6 11.5"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
      />
      <path
        d="M5.7 16.5 C8.1 16.4 10.2 16.4 12.1 16.6"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
      />
      <path
        d="M17.8 11.2 C17.7 13.8 17.8 15.9 17.7 18.1"
        stroke="currentColor"
        strokeWidth="1.85"
        strokeLinecap="round"
      />
      <path
        d="M17.8 11.3 C19.1 11.7 20.1 12.4 20.5 13.4"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
      <path
        d="M15.4 18.3 C15.2 17.3 16.1 16.5 17.2 16.6 C18.1 16.7 18.5 17.6 18.1 18.4 C17.6 19.3 15.7 19.4 15.4 18.3 Z"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function SketchSlidersIcon({ size = 17, className = "" }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path d="M4.2 7.1 C8.8 6.9 14.8 7 19.8 7.2" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      <circle cx="9.2" cy="7.1" r="2.2" fill="var(--sketch-icon-bg, #15171c)" stroke="currentColor" strokeWidth="1.8" />
      <path d="M4.2 12.2 C9.4 12 15.2 12.1 19.8 12.2" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      <circle cx="15.2" cy="12.1" r="2.2" fill="var(--sketch-icon-bg, #15171c)" stroke="currentColor" strokeWidth="1.8" />
      <path d="M4.2 17.3 C9.2 17.1 14.8 17.2 19.8 17.4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      <circle cx="11.1" cy="17.2" r="2.2" fill="var(--sketch-icon-bg, #15171c)" stroke="currentColor" strokeWidth="1.8" />
    </svg>
  );
}

/**
 * Hand-drawn rotating chalk loop spinner for cinema loading state.
 */
export function SketchSpinnerIcon({ size = 38, className = "" }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 40 40"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      {/* Subtle full hand-drawn chalk guide circle */}
      <path
        d="M20.4 5.4 C28.8 5.1 35 11.7 34.7 20.2 C34.4 28.6 28.1 34.9 19.7 34.7 C11.4 34.5 5.2 28.2 5.4 19.8 C5.6 11.6 12.1 5.7 20.4 5.4 Z"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeDasharray="4 4.5"
        opacity="0.34"
      />
      {/* Active bold hand-drawn ink arc */}
      <path
        d="M20.2 5.4 C27.8 5.2 33.9 10.6 34.6 18.2 C34.9 21.1 34.2 24.1 32.8 26.5"
        stroke="currentColor"
        strokeWidth="2.6"
        strokeLinecap="round"
      />
      {/* Loose secondary pen stroke along the arc */}
      <path
        d="M22.4 7.1 C28.4 7.4 32.7 12.1 33.1 18.4"
        stroke="currentColor"
        strokeWidth="1.35"
        strokeLinecap="round"
        opacity="0.6"
      />
    </svg>
  );
}

export function SketchPipIcon({
  size = 17,
  active = false,
  className = "",
}: IconProps & { active?: boolean }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path
        d="M3.8 6.2 C3.6 9.8 3.7 14.2 4 17.6 C4.2 18.8 5.2 19.3 6.5 19.2 C10.4 19 14.2 19.2 17.9 19 C19.3 18.9 20.2 18.1 20.3 16.8 C20.5 13.2 20.4 9.5 20.1 6.1 C19.9 5 18.9 4.5 17.5 4.6 C13.6 4.8 9.7 4.6 6 4.8 C4.7 4.9 3.9 5.3 3.8 6.2 Z"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <rect
        x="11.6"
        y="11.2"
        width="6.2"
        height="5"
        rx="1.2"
        fill={active ? "currentColor" : "none"}
        stroke="currentColor"
        strokeWidth="1.7"
      />
    </svg>
  );
}

export function SketchCameraIcon({ size = 16, className = "" }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path
        d="M4.2 8.8 C4 12.2 4.1 15.2 4.3 17.6 C4.5 18.8 5.4 19.3 6.8 19.2 C10.6 19 14.1 19.2 17.4 19 C18.8 18.9 19.7 18.2 19.8 16.9 C20 14.2 19.9 11.4 19.7 8.8 C19.5 7.7 18.7 7.2 17.4 7.3 L15.6 7.3 L14.4 5.2 C14 4.7 13.3 4.6 12 4.6 C10.7 4.6 10 4.7 9.6 5.2 L8.4 7.3 L6.5 7.3 C5.1 7.3 4.3 7.8 4.2 8.8 Z"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="12" cy="13.2" r="3.1" stroke="currentColor" strokeWidth="1.8" />
    </svg>
  );
}

export function SketchRotateIcon({
  size = 16,
  ccw = false,
  className = "",
}: IconProps & { ccw?: boolean }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      className={className}
      style={ccw ? { transform: "scaleX(-1)" } : undefined}
      aria-hidden="true"
    >
      <path
        d="M17.8 7.6 C16.3 5.5 13.8 4.4 11 4.8 C7.3 5.3 4.7 8.6 5.1 12.4 C5.5 16.2 8.8 18.9 12.6 18.5 C15.2 18.2 17.3 16.6 18.3 14.4"
        stroke="currentColor"
        strokeWidth="1.85"
        strokeLinecap="round"
      />
      <path
        d="M15.4 8.2 L18.5 8.1 L18.2 5"
        stroke="currentColor"
        strokeWidth="1.85"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function SketchFlipIcon({
  size = 16,
  vertical = false,
  className = "",
}: IconProps & { vertical?: boolean }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      className={className}
      style={vertical ? { transform: "rotate(90deg)" } : undefined}
      aria-hidden="true"
    >
      <path d="M12 4.4 L12 19.6" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeDasharray="2.2 2.4" />
      <path d="M9.4 7.6 L4.6 12.2 L9.4 16.4 Z" stroke="currentColor" strokeWidth="1.75" strokeLinejoin="round" />
      <path d="M14.6 7.6 L19.4 12.2 L14.6 16.4 Z" fill="currentColor" fillOpacity="0.24" stroke="currentColor" strokeWidth="1.75" strokeLinejoin="round" />
    </svg>
  );
}

export function SketchFrameStepIcon({
  size = 16,
  forward = true,
  className = "",
}: IconProps & { forward?: boolean }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      className={className}
      style={!forward ? { transform: "scaleX(-1)" } : undefined}
      aria-hidden="true"
    >
      <path d="M6.4 6.5 L14.4 12 L6.4 17.5 Z" stroke="currentColor" strokeWidth="1.85" strokeLinejoin="round" />
      <path d="M17.4 6.4 L17.4 17.6" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" />
    </svg>
  );
}

export function SketchResetIcon({ size = 15, className = "" }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path
        d="M6.2 8.2 C7.8 5.8 10.6 4.6 13.6 5.1 C17.1 5.7 19.4 9.1 18.8 12.7 C18.2 16.3 14.8 18.7 11.2 18.1 C8.8 17.7 6.9 16.1 5.9 14"
        stroke="currentColor"
        strokeWidth="1.85"
        strokeLinecap="round"
      />
      <path
        d="M5.6 5.2 L5.9 8.6 L9.2 8.3"
        stroke="currentColor"
        strokeWidth="1.85"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function SketchFloatingTriangle({
  isHovering = false,
  isDragging = false,
}: {
  isHovering?: boolean;
  isDragging?: boolean;
}) {
  const energized = isHovering || isDragging;

  const hatchPaths = [
    { d: "M47 41 L64 36", w: 1.9 },
    { d: "M47 50 L76 41", w: 1.9 },
    { d: "M53 58 L89 47", w: 1.85 },
    { d: "M64 64 L103 53", w: 1.8 },
    { d: "M79 69 L115 60", w: 1.75 },
    { d: "M96 74 L126 67", w: 1.7 },
  ];

  const mainStroke = "#1c1e24";
  const accentStroke = "#2f323b";

  return (
    <svg
      width="116"
      height="112"
      viewBox="0 0 160 154"
      fill="none"
      className="floating-triangle-svg"
      aria-hidden="true"
    >
      {/* Crisp hand-cut sketchbook paper interior strictly inside the triangle contour */}
      <path
        d="M41 26 C39.5 58 39.2 92 41.2 124.5 C41.6 129.8 44.8 131.8 49.6 129.2 C78.5 113.2 106.4 97.6 131.6 82.2 C136.5 79.1 136.6 74.2 131.3 71.2 C104.5 56.2 74.8 40.6 46.8 25.4 C42.4 23 40.8 24.1 41 26 Z"
        fill="rgba(255, 255, 255, 0.96)"
      />

      {/* Expressive upper-corner diagonal hatching inspired by notebook sketch */}
      <g
        strokeLinecap="round"
        style={{
          opacity: energized ? 0.94 : 0.76,
          transition: "opacity 0.24s ease",
        }}
      >
        {hatchPaths.map((line, i) => (
          <path
            key={i}
            d={line.d}
            stroke={mainStroke}
            strokeWidth={line.w}
          />
        ))}
      </g>

      {/* Primary loose fountain-pen contour */}
      <path
        d="M41 26 C39.5 58 39.2 92 41.2 124.5 C41.6 129.8 44.8 131.8 49.6 129.2 C78.5 113.2 106.4 97.6 131.6 82.2 C136.5 79.1 136.6 74.2 131.3 71.2 C104.5 56.2 74.8 40.6 46.8 25.4 C42.4 23 40.8 24.1 41 26 Z"
        stroke={mainStroke}
        strokeWidth="3.3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />

      {/* Secondary over-sketched offset pen stroke */}
      <path
        d="M44.2 21.5 C42.8 55 41.6 90 40.2 121.2 C40 124.2 42.6 125 46.2 123.3 C77.6 108.4 107.8 92.6 135.2 77.6 C138.2 75.8 137.8 73.1 134 71 C105.8 56.5 74.4 38.2 45.6 22.6"
        stroke={accentStroke}
        strokeWidth="2.3"
        strokeLinecap="round"
        strokeLinejoin="round"
        opacity={0.84}
      />

      {/* Inner upper-edge sketchbook fold crease */}
      <path
        d="M43 32 C64 42 86 52 127 74.5"
        stroke={mainStroke}
        strokeWidth="1.65"
        strokeLinecap="round"
        opacity={0.44}
      />

      {/* Playful hand-drawn sparkles popping on hover / file drag */}
      <motion.g
        strokeWidth="2.3"
        strokeLinecap="round"
        initial={false}
        animate={{
          opacity: isDragging ? 1 : isHovering ? 0.95 : 0,
          scale: isDragging ? 1.12 : isHovering ? 1.02 : 0.65,
        }}
        style={{ transformOrigin: "82px 76px" }}
        transition={{ type: "spring", stiffness: 400, damping: 22 }}
      >
        <path d="M136 33 L140 43 M132 40 L143 36" stroke={mainStroke} />
        <path d="M21 118 C18 122 16 125 14 129" stroke={mainStroke} />
        <path d="M15 120 C19 122 22 124 25 126" stroke={mainStroke} />
        <path d="M25 27 L17 22" stroke={mainStroke} />
        <path d="M31 19 L27 11" stroke={mainStroke} />
      </motion.g>
    </svg>
  );
}

export function SketchFloatingShadow() {
  const stroke = "#1c1e24";

  return (
    <svg
      width="106"
      height="32"
      viewBox="0 0 120 36"
      fill="none"
      className="floating-shadow-svg"
      aria-hidden="true"
    >
      {/* Loose horizon/ground sketch strokes directly below the levitating triangle */}
      <path
        d="M24 8.5 C48 6.2 76 6.4 98 8.2"
        stroke={stroke}
        strokeWidth="2.1"
        strokeLinecap="round"
        opacity="0.82"
      />
      <path
        d="M16 14.5 C46 11.2 82 11.5 106 14.8"
        stroke={stroke}
        strokeWidth="1.65"
        strokeLinecap="round"
        opacity="0.62"
      />

      {/* Hand-drawn oval shadow puddle with delicate white contrast wash */}
      <path
        d="M26 23.5 C42 17.5 82 17.2 98 22.8 C85 29.8 43 30.2 26 23.5 Z"
        fill="rgba(255, 255, 255, 0.76)"
        stroke={stroke}
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        opacity="0.88"
      />

      {/* Diagonal pen-hatched shadow lines inside the oval */}
      <g strokeLinecap="round" opacity="0.78">
        <path d="M35 26.2 L41 20.1" stroke={stroke} strokeWidth="1.5" />
        <path d="M44 27.6 L51 19.2" stroke={stroke} strokeWidth="1.5" />
        <path d="M54 28.1 L61 18.9" stroke={stroke} strokeWidth="1.5" />
        <path d="M64 28.1 L71 19.1" stroke={stroke} strokeWidth="1.5" />
        <path d="M74 27.4 L80 19.6" stroke={stroke} strokeWidth="1.5" />
        <path d="M83 26.2 L88 20.8" stroke={stroke} strokeWidth="1.45" />
      </g>
    </svg>
  );
}

export function SketchPlayTriangle({
  isNear,
  isHovering,
  isDragging,
}: {
  isNear: boolean;
  isHovering: boolean;
  isDragging: boolean;
}) {
  const energized = isHovering || isDragging;

  const hatchPaths = [
    { d: "M51 54 C54 49 57 44 60 40", w: 2.25 },
    { d: "M48 76 C56 64 64 53 71 45", w: 2.35 },
    { d: "M47 97 C58 80 70 64 81 51", w: 2.4 },
    { d: "M47 118 C61 97 76 76 92 58", w: 2.45 },
    { d: "M49 135 C66 111 85 86 103 65", w: 2.4 },
    { d: "M62 136 C79 114 96 92 113 72", w: 2.35 },
    { d: "M78 131 C93 113 108 95 123 78", w: 2.3 },
    { d: "M97 122 C109 109 120 96 132 84", w: 2.2 },
    { d: "M117 111 C124 103 132 95 139 88", w: 2.1 },
  ];

  return (
    <svg
      width="176"
      height="176"
      viewBox="0 0 180 180"
      fill="none"
      className="sketch-play-svg"
      aria-hidden="true"
    >
      {/* Subtle monochrome wash blooming inside on hover */}
      <motion.path
        d="M44 33 L149 91 L43 148 Z"
        fill="rgba(235, 236, 240, 0.72)"
        initial={false}
        animate={{
          opacity: energized ? 0.94 : isNear ? 0.56 : 0.22,
        }}
        transition={{ duration: 0.28 }}
      />

      {/* Diagonal hand-drawn ink hatching strokes */}
      <g
        strokeLinecap="round"
        className="sketch-hatch-group"
        style={{
          opacity: energized ? 0.88 : isNear ? 0.74 : 0.6,
        }}
      >
        {hatchPaths.map((line, i) => (
          <path
            key={i}
            d={line.d}
            stroke="currentColor"
            strokeWidth={line.w}
          />
        ))}
      </g>

      {/* Primary loose fountain-pen triangle contour */}
      <path
        d="M43 32 C41.5 68 41.2 108 43.4 147.5 C43.8 153.5 47.2 156 52.8 152.8 C85.5 134 118.4 115.6 147.8 97.4 C153.4 93.8 153.6 88.2 147.4 84.8 C115.8 67.2 81.5 48.8 49.5 31.2 C44.2 28.4 42.6 29.8 43 32 Z"
        stroke="currentColor"
        strokeWidth="3.1"
        strokeLinecap="round"
        strokeLinejoin="round"
      />

      {/* Secondary over-sketched slightly offset contour */}
      <path
        d="M45.8 25.5 C44.4 64.5 43.2 106.5 41.8 143.5 C41.6 146.8 44.5 147.4 48.4 145.6 C84.2 128.8 119.5 110.2 151.6 92.6 C155.2 90.6 154.5 87.4 150.2 85.2 C117.4 68.4 81.2 46.8 47.6 26.8"
        stroke="currentColor"
        strokeWidth="2.25"
        strokeLinecap="round"
        strokeLinejoin="round"
        opacity={0.82}
      />

      {/* Playful hand-drawn sparkle accents popping around the triangle on proximity/hover */}
      <motion.g
        strokeWidth="2.2"
        strokeLinecap="round"
        initial={false}
        animate={{
          opacity: energized ? 0.96 : isNear ? 0.68 : 0,
          scale: energized ? 1.07 : isNear ? 0.96 : 0.72,
        }}
        style={{ transformOrigin: "90px 90px" }}
        transition={{ type: "spring", stiffness: 380, damping: 24 }}
      >
        <path d="M150 42 L154 52 M146 49 L157 45" stroke="currentColor" />
        <path d="M24 142 C21 146 19 149 17 153" stroke="currentColor" />
        <path d="M18 144 C22 146 25 148 28 150" stroke="currentColor" />
        <path d="M26 36 L19 31" stroke="currentColor" />
        <path d="M31 27 L27 19" stroke="currentColor" />
      </motion.g>
    </svg>
  );
}

/**
 * Hand-drawn local media shelf / library icon for floating sprite orb & TopBar.
 */
export function SketchLibraryIcon({ size = 16, className = "" }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path
        d="M4.2 5.4 C4 9.6 4.1 14.4 4.3 18.6 C5.8 18.9 7.2 18.8 8.6 18.6 C8.8 14.2 8.7 9.6 8.5 5.4 C7.1 5.1 5.6 5.2 4.2 5.4 Z"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M10.4 5.2 C10.2 9.8 10.3 14.2 10.5 18.6 C11.9 18.9 13.4 18.8 14.7 18.5 C14.9 14.1 14.8 9.6 14.5 5.2 C13.2 4.9 11.7 5 10.4 5.2 Z"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M16.2 6.2 C16.9 10.4 17.8 14.5 18.8 18.6 C20.1 18.4 21 18.1 21.8 17.7 C20.8 13.6 19.9 9.5 19.1 5.5 C18.1 5.7 17.1 5.9 16.2 6.2 Z"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M3.2 20.6 C9.4 20.2 15.2 20.3 21.4 20.5"
        stroke="currentColor"
        strokeWidth="1.85"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function SketchSearchIcon({ size = 16, className = "" }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path
        d="M10.6 4.4 C14.3 4.2 17.2 7.1 17 10.8 C16.8 14.5 13.9 17.2 10.2 17 C6.6 16.8 3.9 13.9 4.2 10.2 C4.5 6.6 7.1 4.6 10.6 4.4 Z"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
      />
      <path
        d="M15.4 15.3 L19.8 19.7"
        stroke="currentColor"
        strokeWidth="2.15"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function SketchClockIcon({ size = 16, className = "" }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path
        d="M12.2 4.1 C16.8 3.9 20.1 7.6 19.9 12.1 C19.7 16.7 16.2 20.1 11.7 19.9 C7.2 19.7 3.9 16.2 4.1 11.7 C4.3 7.3 7.8 4.3 12.2 4.1 Z"
        stroke="currentColor"
        strokeWidth="1.85"
        strokeLinecap="round"
      />
      <path
        d="M12 7.6 L11.9 12.2 L15.2 14.1"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function SketchGridIcon({ size = 15, className = "" }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path d="M4.5 4.8 L10.4 4.6 L10.3 10.4 L4.6 10.5 Z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
      <path d="M13.6 4.6 L19.4 4.8 L19.5 10.3 L13.7 10.4 Z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
      <path d="M4.6 13.7 L10.3 13.6 L10.4 19.4 L4.5 19.3 Z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
      <path d="M13.7 13.6 L19.5 13.7 L19.3 19.4 L13.6 19.3 Z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
    </svg>
  );
}

export function SketchListIcon({ size = 15, className = "" }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <circle cx="5.2" cy="7.2" r="1.35" fill="currentColor" />
      <path d="M9 7.2 C12.8 6.9 16.4 7 19.6 7.3" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
      <circle cx="5.2" cy="12.2" r="1.35" fill="currentColor" />
      <path d="M9 12.2 C12.8 11.9 16.4 12 19.6 12.3" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
      <circle cx="5.2" cy="17.2" r="1.35" fill="currentColor" />
      <path d="M9 17.2 C12.8 16.9 16.4 17 19.6 17.3" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
    </svg>
  );
}

export function SketchPlusIcon({ size = 15, className = "" }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path d="M12.1 5.2 C11.9 9.5 12 14.3 12.2 18.8" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" />
      <path d="M5.2 12.1 C9.5 11.8 14.3 11.9 18.8 12.2" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" />
    </svg>
  );
}

/**
 * Hand-drawn monochrome vinyl record SVG with organic concentric grooves & chalk hatching.
 * `tone="dark"` (default) uses chalk strokes for matte-charcoal stage;
 * `tone="light"` uses charcoal-ink outer sketch strokes for pure-white paper cards.
 */
export function SketchVinylArtwork({
  size = 176,
  className = "",
  tone = "dark",
}: IconProps & { tone?: "dark" | "light" }) {
  const outerStroke = tone === "light" ? "#1c1e24" : "#f3f4f7";
  const discFill = tone === "light" ? "#1c1e24" : "#14161b";
  const grooveStroke = "#f3f4f7";
  const labelFill = "#ffffff";

  return (
    <svg width={size} height={size} viewBox="0 0 200 200" fill="none" className={className} aria-hidden="true">
      {/* Matte deep vinyl disc body */}
      <path
        d="M101 10 C152 9 191 49 190 101 C189 152 149 191 98 190 C47 189 9 150 10 99 C11 48 51 11 101 10 Z"
        fill={discFill}
        stroke={outerStroke}
        strokeWidth="2.8"
        strokeLinecap="round"
      />
      {/* Loose outer double-line sketch stroke */}
      <path
        d="M97 6.5 C150 5.5 194 47 193 100 C192 153 151 193.5 99 193 C46 192.5 6.5 151 7 98"
        stroke={outerStroke}
        strokeWidth="1.35"
        strokeLinecap="round"
        opacity={tone === "light" ? "0.52" : "0.45"}
      />
      {/* Hand-drawn concentric vinyl grooves */}
      <circle cx="100" cy="100" r="76" stroke={grooveStroke} strokeWidth="1.15" strokeDasharray="18 7 34 6" opacity="0.34" />
      <circle cx="100" cy="100" r="64" stroke={grooveStroke} strokeWidth="1.15" strokeDasharray="28 9 16 7" opacity="0.28" />
      <circle cx="100" cy="100" r="52" stroke={grooveStroke} strokeWidth="1.15" strokeDasharray="22 8 30 6" opacity="0.32" />
      <circle cx="100" cy="100" r="41" stroke={grooveStroke} strokeWidth="1.05" strokeDasharray="14 6 24 8" opacity="0.24" />
      {/* Subtle diagonal chalk sheen hatching on upper-left & lower-right */}
      <g stroke={grooveStroke} strokeWidth="1.4" strokeLinecap="round" opacity="0.42">
        <path d="M44 62 L62 44" />
        <path d="M36 78 L78 36" />
        <path d="M42 86 L86 42" />
        <path d="M124 158 L158 124" />
        <path d="M136 160 L160 136" />
      </g>
      {/* Chalk-white center paper label */}
      <path
        d="M100.5 68 C118.5 67.5 132.5 82 132 100.5 C131.5 118.5 117.5 132.5 99.5 132 C81.5 131.5 67.5 117.5 68 99.5 C68.5 81.5 82.5 68.5 100.5 68 Z"
        fill={labelFill}
        stroke="#1c1e24"
        strokeWidth="2.2"
      />
      <circle cx="100" cy="100" r="24" stroke="#1c1e24" strokeWidth="1.15" strokeDasharray="4 4" opacity="0.52" />
      {/* Miniature music note doodle on label */}
      <path d="M105 89 V101" stroke="#1c1e24" strokeWidth="1.8" strokeLinecap="round" opacity="0.72" />
      <path d="M105 89 L111 87.5" stroke="#1c1e24" strokeWidth="1.8" strokeLinecap="round" opacity="0.72" />
      {/* Spindle hole */}
      <circle cx="100" cy="100" r="6" fill="#1c1e24" stroke="#1c1e24" strokeWidth="1.5" />
    </svg>
  );
}

/**
 * Hand-drawn articulated turntable tonearm SVG.
 */
export function SketchTonearmSvg({ className = "" }: { className?: string }) {
  return (
    <svg width="74" height="128" viewBox="0 0 74 128" fill="none" className={className} aria-hidden="true">
      {/* Pivot base */}
      <circle cx="48" cy="22" r="13" fill="#15171c" stroke="#f3f4f7" strokeWidth="2.2" />
      <circle cx="48" cy="22" r="5.5" fill="#f3f4f7" />
      {/* Counterweight */}
      <rect x="42" y="4" width="12" height="7" rx="2.5" fill="#15171c" stroke="#f3f4f7" strokeWidth="1.75" />
      {/* S-curved hand-drawn arm tube */}
      <path
        d="M47 34 C46 58 43 74 28 96"
        stroke="#f3f4f7"
        strokeWidth="3.2"
        strokeLinecap="round"
      />
      <path
        d="M49.5 35 C48.5 58 45.5 75 30.5 97"
        stroke="#08090c"
        strokeWidth="1.2"
        strokeLinecap="round"
      />
      {/* Cartridge headshell */}
      <path
        d="M23 93 L33 99 L22 117 L12 111 Z"
        fill="#f3f4f7"
        stroke="#15171c"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <path d="M18 103 L26 108" stroke="#15171c" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

/**
 * Hand-drawn wavy chalk underline for active lyric line in the Lyrics Notebook.
 */
export function SketchWaveUnderline({ className = "" }: { className?: string }) {
  return (
    <svg
      width="160"
      height="10"
      viewBox="0 0 160 10"
      fill="none"
      preserveAspectRatio="none"
      className={className}
      aria-hidden="true"
    >
      <path
        d="M2 6.5 C24 2.8 46 8.2 72 5.2 C98 2.4 126 7.8 158 4.4"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <path
        d="M6 8.2 C38 5.2 78 8.6 150 6.2"
        stroke="currentColor"
        strokeWidth="1.15"
        strokeLinecap="round"
        opacity="0.46"
      />
    </svg>
  );
}

/**
 * Charming hand-drawn film clapboard illustration for Library video card fallback.
 */
export function SketchClapboardArtwork({
  size = 56,
  className = "",
  tone = "dark",
}: IconProps & { tone?: "dark" | "light" }) {
  const stroke = tone === "light" ? "#1c1e24" : "#f3f4f7";
  const bodyFill = tone === "light" ? "#ffffff" : "#1a1d25";
  const topFill = tone === "light" ? "#f4f5f7" : "#15171c";

  return (
    <svg width={size} height={size} viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
      {/* Slate body */}
      <path
        d="M10 24 L54 24 C55.4 34 55 44 53.6 52.5 C40 53.8 24 53.6 10.6 52.4 C9.4 43 9.2 33 10 24 Z"
        fill={bodyFill}
        stroke={stroke}
        strokeWidth="2.1"
        strokeLinejoin="round"
      />
      {/* Hinged top clapper */}
      <path
        d="M9 17.5 L51.5 10.5 L53 19.5 L10.5 24.5 Z"
        fill={topFill}
        stroke={stroke}
        strokeWidth="2.1"
        strokeLinejoin="round"
      />
      {/* Diagonal clapper stripes */}
      <path d="M18 16.5 L21 23 M28 14.8 L31 21.8 M38 13 L41 20.4 M46 11.8 L48.5 19.2" stroke={stroke} strokeWidth="1.8" strokeLinecap="round" />
      {/* Mini play triangle inside slate */}
      <path
        d="M27.5 32.5 L27.8 45.5 L39.5 39 Z"
        stroke={stroke}
        strokeWidth="2"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/**
 * Miniature Oublier triangle home nav icon for the collapsible sidebar.
 */
export function SketchHomeTriangleIcon({ size = 16, className = "" }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path
        d="M6.4 5.2 C6.1 9.8 6.1 14.5 6.5 18.9 C6.7 19.8 7.5 20.1 8.4 19.5 C12.4 17.2 16.2 14.9 19.5 12.7 C20.3 12.2 20.3 11.4 19.4 10.9 C15.8 8.7 11.8 6.6 7.8 4.6 C6.9 4.2 6.4 4.5 6.4 5.2 Z"
        stroke="currentColor"
        strokeWidth="1.85"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path d="M8.4 11.6 L11.4 8.6 M8.6 15.6 L14.4 10.6" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" opacity="0.72" />
    </svg>
  );
}

/**
 * Hand-drawn monochrome Artist silhouette / portrait icon for Local Music sub-tab.
 */
export function SketchArtistIcon({ size = 15, className = "" }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path
        d="M12.2 4.6 C14.6 4.4 16.3 6.2 16.2 8.6 C16.1 10.9 14.3 12.6 11.9 12.5 C9.5 12.4 7.8 10.7 7.9 8.4 C8 6.1 9.8 4.8 12.2 4.6 Z"
        stroke="currentColor"
        strokeWidth="1.85"
        strokeLinecap="round"
      />
      <path
        d="M4.8 19.6 C5.3 15.9 8.2 14.2 12 14.2 C15.8 14.2 18.7 15.9 19.2 19.6"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
      />
    </svg>
  );
}

/**
 * Hand-drawn monochrome Album sleeve + peeking vinyl icon for Local Music sub-tab.
 */
export function SketchAlbumIcon({ size = 15, className = "" }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path
        d="M4.2 5.6 C7.8 5.3 11.8 5.4 15.4 5.7 C15.7 9.6 15.6 14.4 15.3 18.4 C11.7 18.7 7.8 18.6 4.3 18.3 C4 14.2 4 9.7 4.2 5.6 Z"
        stroke="currentColor"
        strokeWidth="1.85"
        strokeLinejoin="round"
      />
      <path
        d="M15.8 7.5 C18.5 7.9 20.2 9.8 20.1 12.1 C20 14.4 18.4 16.3 15.7 16.6"
        stroke="currentColor"
        strokeWidth="1.85"
        strokeLinecap="round"
      />
      <circle cx="9.8" cy="12" r="2.1" stroke="currentColor" strokeWidth="1.5" opacity="0.7" />
    </svg>
  );
}

/**
 * Miniature perched Oublier Floating Triangle Companion for the Living Sprite AudioMini.
 * Shares exact visual DNA with the desktop floating triangle sprite (white paper + dark ink hatching).
 */
export function SketchSpriteCompanion({
  size = 34,
  energized = false,
  className = "",
}: IconProps & { energized?: boolean }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 48 48"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      {/* Crisp white sketchbook paper fill */}
      <path
        d="M11 8.5 C10.4 18.4 10.3 29.2 11.1 39.2 C11.3 41.1 12.6 41.8 14.3 40.9 C23.6 35.8 32.4 30.8 40.2 25.9 C41.9 24.8 41.9 23.1 40.1 22.1 C31.7 17.3 22.2 12.4 13.2 7.8 C11.6 7 11 7.4 11 8.5 Z"
        fill="#ffffff"
      />
      {/* Signature upper-edge diagonal pen hatching */}
      <g stroke="#1c1e24" strokeLinecap="round" opacity={energized ? 0.92 : 0.78}>
        <path d="M13.5 14.2 L20.5 12" strokeWidth="1.45" />
        <path d="M13.6 18.2 L26.5 14.5" strokeWidth="1.45" />
        <path d="M16.4 21.8 L32.2 17.8" strokeWidth="1.4" />
        <path d="M22.2 24.5 L36.8 21.2" strokeWidth="1.35" />
      </g>
      {/* Primary dark ink double-contour */}
      <path
        d="M11 8.5 C10.4 18.4 10.3 29.2 11.1 39.2 C11.3 41.1 12.6 41.8 14.3 40.9 C23.6 35.8 32.4 30.8 40.2 25.9 C41.9 24.8 41.9 23.1 40.1 22.1 C31.7 17.3 22.2 12.4 13.2 7.8 C11.6 7 11 7.4 11 8.5 Z"
        stroke="#1c1e24"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M12.5 6.8 C11.9 17.4 11.4 28.4 10.8 38.2 C10.7 39.4 11.8 39.7 13.1 39.1 C23.1 34.4 32.8 29.3 41.5 24.4"
        stroke="#2f323b"
        strokeWidth="1.45"
        strokeLinecap="round"
        opacity="0.82"
      />
      {/* Tiny joyous hover sparkles */}
      {energized && (
        <g stroke="#ffffff" strokeWidth="1.8" strokeLinecap="round">
          <path d="M42 9 L44 13 M40.5 11.5 L45 10.2" />
          <path d="M5 10 L2.5 7.5" />
        </g>
      )}
    </svg>
  );
}

/**
 * Tiny floating eighth-note doodle drifting above the Living Sprite AudioMini while playing.
 */
export function SketchTinyNoteIcon({ size = 14, className = "" }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" fill="none" className={className} aria-hidden="true">
      <path
        d="M9.6 13.2 V4.2 C11.6 4.4 13.4 5.4 14.1 6.9"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <ellipse cx="7.4" cy="13.4" rx="2.5" ry="1.9" transform="rotate(-16 7.4 13.4)" fill="currentColor" />
    </svg>
  );
}

/**
 * Hand-drawn monochrome Settings Gear icon for the left sidebar bottom slot.
 */
export function SketchGearIcon({ size = 16, className = "" }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path
        d="M12.1 8.4 C14.1 8.3 15.7 9.9 15.6 12 C15.5 14.1 13.9 15.7 11.9 15.6 C9.9 15.5 8.3 13.9 8.4 11.9 C8.5 9.9 10.1 8.5 12.1 8.4 Z"
        stroke="currentColor"
        strokeWidth="1.85"
        strokeLinecap="round"
      />
      <path
        d="M12 3.5 V5.9 M12 18.1 V20.5 M3.5 12 H5.9 M18.1 12 H20.5 M5.9 6.1 L7.7 7.8 M16.3 16.2 L18.1 18 M18.1 6 L16.3 7.8 M7.7 16.2 L5.9 18.1"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
      />
    </svg>
  );
}

/**
 * Hand-drawn monochrome Shield icon for Permissions & Privacy settings.
 */
export function SketchShieldIcon({ size = 16, className = "" }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path
        d="M12 3.8 C14.8 5.2 17.4 5.9 19.6 6.2 C19.4 12.4 17.2 17.2 12 20.4 C6.8 17.2 4.6 12.4 4.4 6.2 C6.6 5.9 9.2 5.2 12 3.8 Z"
        stroke="currentColor"
        strokeWidth="1.85"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M8.8 12.1 L11.1 14.3 L15.4 9.7"
        stroke="currentColor"
        strokeWidth="1.85"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
