const express = require('express');
const requireLogin = require('../auth/require-login');

// A small page with the details of the logged-in user. It only reads req.user (which never holds the password hash).
function createAccountRouter() {
  const router = express.Router();
  router.use(requireLogin);
  router.get('/', (req, res) => res.render('account', { title: 'Account' }));
  return router;
}

module.exports = { createAccountRouter };
