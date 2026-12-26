---
title: Works Done
summary: Every completed project, and the report we show prospective clients.
order: 40
module: works-done
---

## Works Done {#works-done-page screen=projects.works-done}

[Works Done](#/works-done) lists every completed project, newest first. Use it to answer "what have you built before?".

![Works Done](shot:works-done-list)

A project joins the list by itself when its status becomes **Completed**, and leaves it when it is reopened. See [Complete a project](#projects-complete).

### Find past work {#works-done-find}

1. Open [Works Done](#/works-done).
2. Choose a **Year**, a **Client** or a **Type**, or type in **Search works done**. On a phone, press **Filter** for the first three.
3. Press a project to open its record.

### Print the report {#works-done-print}

1. Choose the filters you want, such as only websites.
2. Press **Print**. The Works Done Report opens in the preview.
3. Press **Download PDF** to save it, or **Print**.

The report holds every project the filters match. To work on the list in Excel instead, press **Export**.

```shot works-done-list
open: #works-done
as: lead1
crop: #app-main
marks:
  1: css input[name="q"] | Search
  2: button "Print" | The report, as filtered
  3: button "Export" | The same list for Excel
```
