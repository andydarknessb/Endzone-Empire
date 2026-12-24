import SnowLayers from './SnowLayers';

/** The stepped snow behind the panels. Decorative, so hidden from assistive tech. */
export default function SnowGround({ look }) {
  return (
    <div className="po-ground" aria-hidden="true" data-testid="playoff-snow-ground">
      <SnowLayers look={look} />
    </div>
  );
}
