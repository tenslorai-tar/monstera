---
id: make-scanned-pages-searchable
title: Make scanned pages searchable (OCR)
summary: Recognise the text in scanned pages so you can search, select and copy it.
keywords: [ocr, scan, scanned, recognise text, recognize, text recognition, searchable pdf, image to text, tesseract, languages, hebrew, arabic, right to left, recognise again]
commands: [document.ocr, start.ocr]
contexts: [dialog.ocr, dialog.ocr-outcome, tools]
---
A scanned page is only a picture, so its words cannot be searched or selected. Text recognition (OCR) reads the words and adds an invisible layer of text in exactly the right places. The page looks the same, but now you can search, select and copy.

## Steps

1. In the rail, choose **Tools**, then **OCR pages** in the **OCR** group (its full name is **Make scanned pages searchable**).
2. In **Languages of the text (up to three)**, tick the language. If a page mixes languages, tick each of them; they are read together.
3. Choose **This page** or **All pages**, then **Recognise**.
4. Progress shows in the status bar. When it finishes, the **Recognition** window says how many pages were read.

![The Recognise text window with its languages and This page / All pages](screenshot:make-scanned-pages-searchable-1)

## Good to know

- Recognition runs on this computer. Nothing is sent anywhere.
- Only pages that are mostly a picture are read. A page that has text of its own is left alone, and the result says so. Hidden text added by another program counts as the page's own text too. A page with only a few words on a large picture, such as a photograph with a caption, still counts as a picture.
- A page Monstera recognised before can be read again, for example in another language. Choose **This page** and it is read again. With **All pages**, Monstera first says how many pages it has already recognised and asks: **Read all again**, or **Only new pages**. The new reading replaces the old one, so a search finds each word once. Words the document had before are kept.
- Hebrew and Arabic are read in the order they are typed, together with English words, numbers and dates on the same line.
- If you recognised Hebrew or Arabic pages with an earlier version of Monstera, recognise them again. Earlier versions stored those words backwards, so a search did not find them. When you open such a file, Monstera says so once and offers **Recognise again…**. Nothing in the file changes until you do it and save.
- A page that is a picture shows **This page is a picture, so there is no text to select or search.**
- A list's bullets are read as bullets, whatever their shape, so the list stays a list when you edit it or export it to Word.
- If you stop it early, the pages already done keep their text.
- Each page can be undone with **Ctrl+Z**.
- The window opens with the languages set in **Settings**, **OCR** page, **Recognition languages**. Choosing others in the window changes that run only.
- If the window says no recognition models are installed, text recognition is not available in this copy of Monstera.
- Handwriting is not read this way. See "Read handwriting with Azure or Claude".

<!--
Screenshots to capture:
1. make-scanned-pages-searchable-1 — A scanned 3-page document, Tools section, dialog.ocr with English and All pages. Frame the dialog.
-->
