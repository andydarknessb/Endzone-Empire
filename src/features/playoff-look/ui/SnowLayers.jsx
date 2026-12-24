/**
 * The flake layers both the ground and the sign's sky draw; the Final adds trophy-gold flakes and three fireworks.
 */
export default function SnowLayers({ look }) {
  const { final } = look.round;
  return (
    <>
      <span className="po-l po-far" />
      <span className="po-l po-mid" />
      <span className="po-l po-near" />
      {final && <span className="po-l po-trophy" />}
      {/* Keyed on the bump: a new score remounts the fireworks, and their CSS animation plays on mount. */}
      {final && [1, 2, 3].map((n) => <span key={`${look.bump}-${n}`} className={`po-fw po-f${n}`} />)}
    </>
  );
}
