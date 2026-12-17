import { Box } from '@mui/material';
import { psRootSx } from './root';

// The frame every Play-select league page sits in: the ps-root token context around a
// 1100px column. The column's data-testid is the page's own; breadcrumb, headings,
// skeletons and Frames stay in the page.
export function PageShell({ children, testId }) {
  return (
    <Box className="ps-root" sx={{ ...psRootSx, minHeight: '100%' }}>
      <Box
        data-testid={testId}
        sx={{
          maxWidth: '1100px',
          marginX: 'auto',
          boxSizing: 'border-box',
          padding: { xs: '14px 16px 48px', sm: '24px 32px 64px' },
          display: 'flex',
          flexDirection: 'column',
          gap: { xs: '16px', sm: '24px' },
        }}
      >
        {children}
      </Box>
    </Box>
  );
}
