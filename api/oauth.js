import { postgres } from './gifts.js';
import { oauthHandler } from '../lib/google-auth.js';

export default oauthHandler(postgres);
