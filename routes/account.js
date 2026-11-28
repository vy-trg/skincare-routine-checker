const express = require('express');
const requireLogin = require('../auth/require-login');
const bcrypt = require('bcryptjs');
const { BCRYPT_COST } = require('../auth/passport');
const { SKIN_TYPES } = require('../lib/skin-types');
const { normalizeEmail, validateProfile, validatePasswordChange, SAME_PASSWORD_MESSAGE } = require('../lib/validation');
const { summaryLine } = require('../lib/account-page');
const { createPasswordLimiter, waitMinutes, limitMessage } = require('../auth/rate-limit');

const SAVED = ['profile', 'password']; // the only values of ?saved= that show a notice

// accounts: createAccountStore(pool) from db/accounts.js. The user id always comes from req.user.id.
function createAccountRouter({ accounts }) {
  const router = express.Router();
  router.use(requireLogin);

  async function renderAccount(req, res, status, { errors = {}, values, notice = null } = {}) {
    const user = req.user;
    res.status(status).render('account', {
      title: 'Account',
      summaryText: summaryLine(await accounts.summary(user.id)),
      skinTypes: SKIN_TYPES,
      errors,
      notice,
      values: values || { display_name: user.display_name || '', skin_type: user.skin_type || '', skin_type_other: user.skin_type_other || '' },
    });
  }

  const passwordLimiter = createPasswordLimiter({
    handler: (req, res) => {
      const info = req.rateLimit || {};
      const minutes = waitMinutes(info.resetTime);
      return renderAccount(req, res, 429, { errors: { password_form: limitMessage(minutes) } });
    },
  });

  router.get('/', (req, res) => renderAccount(req, res, 200, { notice: SAVED.includes(req.query.saved) ? req.query.saved : null }));

  router.post('/profile', async (req, res) => {
    const { errors, clean } = validateProfile(req.body);
    if (Object.keys(errors).length > 0) {
      return renderAccount(req, res, 400, {
        errors,
        values: { display_name: clean.displayName || '', skin_type: clean.skinType || '', skin_type_other: clean.skinTypeOther || '' },
      });
    }
    await accounts.updateProfile(req.user.id, clean);
    res.redirect('/account?saved=profile');
  });

  router.post('/password', passwordLimiter, async (req, res, next) => {
    const { errors } = validatePasswordChange(req.body);
    try {
      // The current password is checked even when the new one is invalid, so all errors show together.
      // Only a wrong current password answers 401, which is what the limiter counts (auth/rate-limit.js).
      let wrongCurrent = false;
      if (!errors.current_password) {
        const hash = await accounts.getPasswordHash(req.user.id);
        wrongCurrent = !hash || !(await bcrypt.compare(req.body.current_password, hash));
        if (wrongCurrent) errors.current_password = 'That is not your current password.';
        else if (req.body.new_password === req.body.current_password && !errors.new_password) errors.new_password = SAME_PASSWORD_MESSAGE;
      }
      if (Object.keys(errors).length > 0) return renderAccount(req, res, wrongCurrent ? 401 : 400, { errors: { password: errors } }); // no password is sent back
      await accounts.setPassword(req.user.id, await bcrypt.hash(req.body.new_password, BCRYPT_COST), req.sessionID);
      res.redirect('/account?saved=password');
    } catch (err) {
      next(err);
    }
  });

  // Delete: a page that says what will go, then a form where the person types their own email.
  async function renderDelete(req, res, status, error, typed) {
    res.status(status).render('account-delete', {
      title: 'Delete Account', summaryText: summaryLine(await accounts.summary(req.user.id)), error, typed: typed || '',
    });
  }

  router.get('/delete', (req, res) => renderDelete(req, res, 200, null));

  router.post('/delete', async (req, res, next) => {
    const typed = typeof req.body.confirm_email === 'string' ? req.body.confirm_email : '';
    if (normalizeEmail(typed) !== normalizeEmail(req.user.email)) {
      return renderDelete(req, res, 400, 'That is not the email of this account. Type it exactly to confirm.', typed.trim());
    }
    try {
      await accounts.deleteAccount(req.user.id);
      req.logout((err) => {
        if (err) return next(err);
        res.render('account-deleted', { title: 'Account Deleted' });
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}

module.exports = { createAccountRouter };
