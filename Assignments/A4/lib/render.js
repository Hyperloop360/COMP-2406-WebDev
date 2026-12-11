// Helpers shared by the route files for rendering the PUG pages

function pageData(title, active, extra = {}) {
    return { title: 'Paws & Claws - ' + title, active, css: [], scripts: [], ...extra };
}

// Simple error page (still has the common header and footer)
function sendErrorPage(res, status, message, backHref = '/', backText = '\u2190 Back to Home') {
    res.status(status).render('error', pageData('Error', '', { message, backHref, backText }));
}

module.exports = { pageData, sendErrorPage };
