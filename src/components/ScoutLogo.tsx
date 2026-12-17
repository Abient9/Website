/**
 * Scout's mark — the red dragon logo Smith chose (public/scout-logo.png).
 * The image is pre-cropped tight around the dragon so it fills the frame.
 * One shared component used for the floating button, the chat header, and
 * anywhere else Scout needs an avatar. It fills its box completely
 * (object-cover) so there are no dark gaps or black corners — the parent
 * controls the shape (the round button clips it to a circle, like the
 * previous shield mark). Size comes from `className`.
 */
export function ScoutLogo({ className }: { className?: string }) {
  return (
    <img
      src="/scout-logo.png"
      alt="Scout"
      className={`scout-logo-img object-cover ${className ?? ''}`}
      aria-hidden="true"
      draggable={false}
    />
  );
}
