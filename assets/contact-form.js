document.querySelectorAll('.contact-form').forEach(form => {
    const submitButton = form.querySelector('button[type="submit"]');
    const status = form.querySelector('.contact-form-status');
    if (!submitButton || !status) {
        console.error('Contact form is missing its submit button or status message.');
        return;
    }

    const submitLabel = submitButton.textContent.trim();
    let resetTimer;

    form.addEventListener('submit', () => {
        window.clearTimeout(resetTimer);
        submitButton.disabled = true;
        submitButton.textContent = 'Sending...';
        status.textContent = 'Your message is being sent to Google Forms in a new tab. Check that tab for confirmation.';

        resetTimer = window.setTimeout(() => {
            submitButton.disabled = false;
            submitButton.textContent = submitLabel;
        }, 5000);
    });
});
