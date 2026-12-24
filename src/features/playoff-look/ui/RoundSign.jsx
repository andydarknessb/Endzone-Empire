import { Box } from '@mui/material';
import { Pictogram, SR_ONLY_SX } from '../../../shared/ui/playselect';
import SnowLayers from './SnowLayers';

/**
 * The round sign band above the page head: the round's name and stakes, the
 * Snow switch, and the snow in its sky. A plain div, not a heading, so the
 * page's heading order does not change.
 */
export default function RoundSign({ look }) {
  const { round, snowOn, toggleSnow } = look;
  return (
    <div className="po-sign po-cap" data-testid="playoff-round-sign">
      {snowOn && (
        <div className="po-sky" aria-hidden="true" data-testid="playoff-sign-sky">
          <SnowLayers look={look} />
        </div>
      )}
      <span className="po-lights po-top" aria-hidden="true" />
      <span className="po-lights po-bot" aria-hidden="true" />
      <div className="po-body">
        <span className="po-picto">
          <Pictogram kind={round.final ? 'trophy' : 'bracket'} width="100%" color={round.final ? 'var(--ps-trophy)' : undefined} />
        </span>
        <div className="po-words">
          <p className="po-title">
            {round.stakes && <Box component="span" sx={SR_ONLY_SX}>Playoffs: </Box>}
            {round.title}
          </p>
          {round.stakes && <p className="po-stakes">{round.stakes}</p>}
        </div>
        <button type="button" className="po-toggle" aria-pressed={snowOn} onClick={toggleSnow}>
          {`Snow: ${snowOn ? 'On' : 'Off'}`}
        </button>
      </div>
    </div>
  );
}
