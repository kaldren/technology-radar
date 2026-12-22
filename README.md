# Technology Radar

An interactive companion to the latest [Thoughtworks Technology Radar](https://www.thoughtworks.com/radar), with notes on the matching Azure, AWS and Google Cloud services.
Unofficial, and not affiliated with Thoughtworks. The radar is © Thoughtworks, Inc.

    npm install
    npm run dev

The whole site is static and built from one file, `src/radar.json`.

On the 1st of each month, `.github/workflows/site.yml` checks thoughtworks.com. If there is a new edition, it:

1. reads names, rings and movement from the PDF (`pipeline/extract.py`, no AI)
2. has Claude write the notes, with links from the Microsoft, AWS and Google documentation search (`pipeline/enrich.py`)
3. replaces `src/radar.json` and publishes the site

If a check fails, GitHub emails you and the current edition stays online. This needs one Actions secret: `ANTHROPIC_API_KEY`.
The site stores facts, original notes and links, never Thoughtworks' text or PDF.

`npm run update` does the same check on your machine.
