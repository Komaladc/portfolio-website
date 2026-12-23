# Portfolio backend

The backend serves the portfolio and provides a password-protected editor. The dashboard saves edits to SQLite, so changes are shared with public visitors rather than stored only in the browser.

## Run locally
1. Use Node.js 22.5 or newer. Copy `.env.example` to `.env` and set a private `ADMIN_PASSWORD` (at least 8 characters) and long random `SESSION_SECRET` if you do not already have a local `.env`.
2. From the repository root, run `npm.cmd --prefix portfolio-backend install`.
3. Start the server with `npm.cmd --prefix portfolio-backend start`, or choose **Start portfolio backend** from VS Code's Run Task menu.
4. Open the site at `http://localhost:3000` and the private dashboard at `http://localhost:3000/admin`.

## Deploy on Render
1. In Render, choose **New > Blueprint** and connect this GitHub repository. Render reads the root `render.yaml` to create the Node web service. Keep the service root at the repository root; the portfolio pages and assets are outside `portfolio-backend`.
2. Set `ADMIN_PASSWORD` to a private password of at least 8 characters when prompted. Render generates `SESSION_SECRET` automatically.
3. The Blueprint uses a paid Starter web service and a persistent disk so admin edits, blog posts, and uploads survive restarts and deploys.
4. Test the Render service URL at `/admin`. To use `https://www.komaladhikari.com.np/admin`, add that custom domain to the Render service and update the domain's DNS records to the values Render provides. This routes the website through the backend instead of GitHub Pages.

The dashboard can edit headings, text, buttons and links, and images on Home, About, Experience, Projects & Initiatives, Contact, Research, Certifications, Gallery, Blog, and Resume. It can also add, edit, and remove content boxes in the available sections of each page; box edits are saved as drafts and go live when **Publish changes** is clicked. Header and footer buttons are shared across every page. Home Journey entries are displayed newest first based on the year or year range in their subtitle, with legacy entries that put the year in the heading also supported. The dashboard can create, edit, preview, publish, save as draft, or delete database-backed blog posts. The blog editor includes rich text formatting, featured-image uploads, URL slugs, categories, and SEO metadata. Only published blog posts are shown publicly. The Blog page also has an External blog links manager for adding, editing, and removing links to articles hosted on other sites; titles, categories, descriptions, and cover images are optional, and each saved link is shown as a card on the public Blog page. Image fields accept direct HTTP(S) image URLs or JPG, PNG, and WebP uploads up to 5 MB; they show an in-dashboard preview, alt text, and a visibility toggle.

The Contact page's **Send a message** form posts its fields to the configured Google Form and opens Google's response page in a new tab for confirmation. To also store responses in Google Sheets, link a spreadsheet from the form's Responses tab and allow the intended visitors to submit responses.

Page text, links, and image edits update the preview as you type. Publishing Home writes a rendered copy of the changes to the repository's root `index.html` as well as SQLite, so the static Home page reflects published edits too. Other page edits are saved in SQLite and appear on public requests routed through this backend. Publishing refreshes other open frontend tabs in the same browser. The dashboard is not linked in the public navigation. `/admin` requires the password configured in `.env`; keep the backend and its environment variables on a trusted host. The server process must have write access to `index.html` for Home publishing to succeed.

## Stored content
- SQLite database: `./data/portfolio.db` (override with `DB_PATH`)
- Blog posts are stored in the `blog_posts` SQLite table and served dynamically at `/blog/<slug>`.
- External article cards are stored in `external_blog_links`; `/api/blog-posts/public` returns published posts and external links together.
- Uploaded images: `./data/uploads/`
- Both are created automatically when the server starts.
- Local `.env`, database files, and uploads are excluded from Git.
- For production, set a persistent `DB_PATH`/volume so database edits and uploaded files survive restarts, use a long stable `SESSION_SECRET`, and set `COOKIE_SECURE=true` behind HTTPS. A static-only deployment does not provide persistent editing; deploy this Node backend and route the portfolio domain through it.
