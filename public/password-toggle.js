// Show/Hide buttons for password fields (views/partials/password-toggle.ejs). The buttons are hidden in the markup and
// shown here, so without JavaScript the field simply stays a password field. The pure part is tested in
// lib/password-toggle.test.js.
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  } else {
    api.start(root.document);
  }
})(typeof self !== 'undefined' ? self : this, function () {
  // What a click does to an input of this type: password <-> text. Any other type is left as a password.
  function next(type) {
    var showing = type === 'password';
    return { type: showing ? 'text' : 'password', label: showing ? 'Hide' : 'Show', pressed: showing };
  }

  function start(doc) {
    Array.prototype.forEach.call(doc.querySelectorAll('.pw__toggle'), function (button) {
      var input = doc.getElementById(button.getAttribute('aria-controls'));
      if (!input) return; // no field to control: the button stays hidden
      button.hidden = false;
      button.addEventListener('click', function () {
        var state = next(input.type);
        input.type = state.type;
        button.setAttribute('aria-pressed', state.pressed ? 'true' : 'false');
        button.querySelector('.pw__label').textContent = state.label;
        button.classList.toggle('is-on', state.pressed);
      });
    });
  }

  return { next: next, start: start };
});
