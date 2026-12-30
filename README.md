# Statement reader

A web page that opens a PalmPay statement (PDF) and explains it: money in and out by date, who got the money, a search over every transaction, payments worth checking and quick answers such as "What changed from before?".

It opens on a made-up sample, so you can try it without a statement.

## Privacy

The PDF is read in the browser, on the user's own device. The host only hands out the page's files. There is no server code, no database, no AI and no tracking, and closing the tab wipes everything.

`vercel.json` backs this up with a `Content-Security-Policy`. The browser refuses background requests (`connect-src 'none'`), forms, and scripts or images from other sites. Don't loosen those rules, and don't add analytics, or the promise on the page stops being true.

**Never commit a real statement.** `.gitignore` blocks PDF, Excel and CSV files, because statements hold other people's names as well as your own.

## Run it on your computer

There is nothing to install or build. From this folder:

```
npx serve .
```

Then open the address it prints. Opening `index.html` by double-clicking won't work, because browsers block module scripts from files.

## Put it on Vercel

1. In Vercel, choose **Add New > Project** and import this repo.
2. Leave every setting as it is. `vercel.json` already tells Vercel there is nothing to build.
3. Press **Deploy**.

Every push to `main` then updates the site.

## What's in here

| File | What it does |
| --- | --- |
| `index.html`, `styles.css` | The page |
| `app.js` | Opening a file, the date filter, drawing, search and saving as CSV |
| `statement.js` | Reads the PDF, sorts each line, works out totals, explanations and quick answers |
| `sample.js` | Builds the made-up sample |
| `vendor/` | [PDF.js](https://mozilla.github.io/pdf.js/) 6.2.108, which reads the PDF |
| `fonts/` | Inter and Space Grotesk |
| `test/` | Checks for the sums. Run them with `npm test` (Node 20 or later) |

## How it knows a statement was read correctly

It adds up every line and compares the result with the totals printed on the statement. If they don't match, the page says so.

PalmPay doesn't print a running balance, so the balance shown is an estimate worked out from the entries.

## Limits

- PalmPay statements only, for now.
- PDFs locked with a password have to be unlocked first.
- Not made by or connected to PalmPay.
