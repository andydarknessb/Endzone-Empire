import { read } from '../../lib/resourceCache';
import { hasSessionHint } from '../../lib/sessionHint';

// A hinted hard load starts from the viewer's device copy, so ProtectedRoute paints the page before the
// session is restored (ADR 0074). A paint, never an auth decision: FETCH_USER still answers for the session.
function viewerOnDevice() {
  if (!hasSessionHint()) return {};
  const viewer = read(['viewer'])?.data;
  return viewer?.id ? viewer : {};
}

const userReducer = (state = viewerOnDevice(), action) => {
  switch (action.type) {
    case 'SET_USER':
      return action.payload;
    case 'UNSET_USER':
      return {};
    default:
      return state;
  }
};

// user will be on the redux state at:
// state.user
export default userReducer;
