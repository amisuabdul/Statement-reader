# Statement reader

A web page that opens a bank statement (PDF) and explains it: money in and out by date, who got the money, a search over every transaction, payments worth checking and quick answers such as "What changed from before?".

It opens on a made-up sample, so you can try it without a statement.

## Which banks

- **PalmPay** has rules of its own, checked against a real statement.
- **Any other bank** is read by finding the table's headings, such as Date, Debit, Credit and Balance. This has been tested on made-up statements in about 20 layouts, some modelled on how OPay, Kuda, Moniepoint, GTBank, Access Bank, Zenith Bank and UBA are described as setting theirs out. It hasn't been tested on a real statement from any of them yet.

Before it shows a figure, the page has to prove it. Every balance must follow from the one before, or the entries must add up to the totals the bank printed. If neither holds, it shows no figures and offers to make a scrambled copy instead.

## Privacy

The PDF is read in the browser, on the user's own device. The host only hands out the page's files. There is no server code, no database, no AI and no tracking, and closing the tab wipes everything. A password typed for a locked PDF stays on the device too.

`vercel.json` backs this up with a `Content-Security-Policy`. The browser refuses background requests (`connect-src 'none'`), forms, and scripts or images from other sites. Don't loosen those rules, and don't add analytics, or the promise on the page stops being true.

**Never commit a real statement.** `.gitignore` blocks PDF, Excel and CSV files, because statements hold other people's names as well as your own. GitHub's upload page doesn't apply that list, so take care there.

## Adding a bank

1. Someone opens their statement, and the page says it can't read it.
2. They press **Make a scrambled copy**. It keeps the layout and replaces names, numbers and amounts at random, on their device. They check it, save it and send it to you.
3. Work out the bank's rules from the copy, write `banks/<name>.js` the way `banks/palmpay.js` is written, and list it in `read.js`. Often a new heading or date style in `banks/any.js` is enough, and helps every bank at once.
4. Add a made-up statement with that layout to `test/`, and run `npm test`.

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

Every push to `main` then updates the site. A push to any other branch makes a separate test copy.

## What's in here

| File | What it does |
| --- | --- |
| `index.html`, `styles.css` | The page |
| `app.js` | Opening a file, the date filter, drawing, search and saving |
| `read.js` | Opens the PDF and picks the bank's reader |
| `banks/palmpay.js` | PalmPay's layout and wording |
| `banks/any.js` | Finds the columns of any other statement and proves the figures |
| `statement.js` | Works out totals, explanations and quick answers |
| `scramble.js` | Makes the scrambled copy |
| `sample.js` | Builds the made-up sample |
| `vendor/` | [PDF.js](https://mozilla.github.io/pdf.js/) 6.2.108, which reads the PDF |
| `fonts/` | Inter and Space Grotesk |
| `test/` | Checks, using made-up statements only. Run them with `npm test` (Node 20 or later) |

## Limits

- Scans and photos of statements have no text in them, so they can't be read.
- If a bank prints no opening or closing balance, nothing can prove the very first line's amount, or show that a line is missing from the start or end.
- PalmPay doesn't print a running balance, so its balance is an estimate worked out from the entries.
- If a file holds two accounts, only the first is shown.
- Not made by or connected to any bank.
