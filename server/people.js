// The gender question at sign-up. It keeps pictures of the person true to them:
// the AI shows a woman or a man to match, and "Prefer not to say" keeps pictures neutral.
import { UserError } from './errors.js';
import { loadSetting } from './settings.js';

export const GENDERS = { female: 'Female', male: 'Male', none: 'Prefer not to say' };
/** Changed in the admin panel (People). On by default. */
export const DEFAULT_SIGNUP = { gender: true };

export const signupSettings = () => ({ ...DEFAULT_SIGNUP, ...loadSetting('signup') });
export const askGender = () => signupSettings().gender;

export function cleanGender(value) {
  const gender = String(value ?? '');
  if (!Object.hasOwn(GENDERS, gender)) throw new UserError(400, 'Please choose Female, Male or Prefer not to say.', { field: 'gender' });
  return gender;
}

/** The gender pictures of this person should show: '' while the question is off, unanswered or declined. */
export const pictureGender = (user) => (askGender() && (user.gender === 'female' || user.gender === 'male') ? user.gender : '');
