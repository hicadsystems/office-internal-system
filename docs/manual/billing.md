---
title: Billing
summary: Set rates, draft and issue invoices, record payments and read what is owed.
order: 100
module: invoices
---

Billing is for administrators only. Work in this order for a new client: enter its billing details and rate, let the team log time, draft an invoice, issue it, send it, and record the payment.

## Invoices {#billing-invoices screen=billing.invoices}

[Invoices](#billing/invoices) lists every invoice, drafts first and then the newest. The strip at the top says what is outstanding, what is overdue and what was paid this month.

![Invoices](shot:billing-invoices-list)

| Status | What it means |
| --- | --- |
| **Draft** | Being prepared. It has no number and can change. |
| **Issued** | Sent or ready to send. It has a number and never changes. |
| **Part Paid** | Some of it is paid. |
| **Paid** | All of it is paid. |
| **Overdue** | Its due date has passed and something is still owed. |
| **Void** | Cancelled. It keeps its number, which is never used again. |

### Draft an invoice {#billing-draft needs="billing.invoices add"}

1. Open [Invoices](#billing/invoices) and press **New Invoice**.
2. Choose the **Client**. Only clients with billing details are offered.
3. Choose a **Project**, or leave it empty for all of the client's projects.
4. Enter the period. ![The New Invoice form](shot:billing-new-form)
5. Press **Create Draft**. The draft opens with the period's billable time that is on no other invoice.

The time on a draft is locked, so nobody can change it or bill it twice.

### Finish a draft {#billing-draft-lines needs="billing.invoices edit"}

1. Open the draft and read its lines. There is one for each person, project and rate. ![A draft invoice](shot:billing-draft-dialog)
2. To leave out some of the time, press the number of entries under a line and remove those you do not want. The cross at the end removes the whole line.
3. To bring in more time, press **Add Time**, untick what you do not want and press **Add to Invoice**.
4. For something with a set price, press **Add Fixed Line** and enter its **Description**, **Quantity** and **Unit Price**.
5. Press **Preview** to see it as the client will.

A yellow message means that some of the time has no rate. Add one as [Add a rate](#billing-rate-add) says. The draft takes it at once.

If the draft is not needed, press **Delete Draft**. Its time is released.

### Issue an invoice {#billing-issue needs="billing.invoices approve"}

1. Open the draft and press **Issue**.
2. Check the number, the total and the due date in the message.
3. Press **Issue**.

> **Important:** An issued invoice never changes. If it is wrong, void it and issue a new one.

### E-mail an invoice {#billing-email needs="billing.invoices edit"}

1. Open the issued invoice and press **E-mail Invoice**.
2. Check the address in the message. It is the client's **Invoice E-mail**.
3. Press the **Send** button. The client gets the invoice as a PDF.

**History**, at the foot of the invoice, says who sent it, when and where. If it could not be sent, a message says so and nothing changes.

### Record a payment {#billing-payment needs="billing.invoices edit"}

1. Open the invoice and press **Record Payment**.
2. Check the **Date** and the **Amount**. The amount starts as all that is owed. For a part payment, type what came in. ![Recording a payment](shot:billing-payment-form)
3. Choose the **Method** and type the bank's **Reference**.
4. Press **Record Payment**. The invoice becomes **Part Paid** or **Paid**.

{needs="billing.invoices delete"} If a payment was entered by mistake, press the bin beside it under **Payments** and give the reason.

### Void an invoice {#billing-void needs="billing.invoices approve"}

1. Open the invoice. If it has payments, remove them first.
2. Press **Void** at the bottom.
3. Write the **Reason** and press **Void Invoice**.
4. Draft a new invoice. The time that was on the old one is free again.

### Print the billing report {#billing-report}

1. Choose the client, status or year you want on [Invoices](#billing/invoices).
2. Press **Print**. The report opens in the preview.

**Export** saves the same invoices for Excel, and **Export Payments** their payments.

## Rates and Billing Details {#billing-rates screen=billing.rates}

[Rates and Billing Details](#billing/rates) holds who each invoice is addressed to and what an hour costs.

![Rates and Billing Details](shot:billing-rates-list)

### Enter a client's billing details {#billing-details needs="billing.rates edit"}

A client needs these before its first invoice.

1. Open [Rates and Billing Details](#billing/rates) and press the client.
2. Press **Add Details**, or **Edit Details** if it has some.
3. Type the name and address in **Bill-To Text**, as they should be printed.
4. Type where invoices are sent in **Invoice E-mail**.
5. Press **Save**.

### Add a rate {#billing-rate-add needs="billing.rates edit"}

1. Open the client and press **Add Rate**. ![A client's rates](shot:billing-rates-dialog)
2. Choose what it **Applies To**: the client, everyone on one project, or one person on one project.
3. Type the **Hourly Rate**.
4. Enter the day it starts in **Valid From**.
5. Press **Add Rate**.

The old rate stays in the history and still prices the time before that day. To correct a rate, add it again with the same start day.

### Which rate is used {#billing-rate-order}

The most exact rate on the day of the work is used, in this order:

- the person's rate on the project
- the project's rate
- the client's rate
- the default rate in [Settings](#admin/settings)

If there is none, the time has no rate and the invoice cannot be issued.

VAT, the payment terms, the start of the invoice number and the bank details are also in [Settings](#admin/settings).

```shot billing-invoices-list
open: #billing/invoices
as: admin
crop: #app-main
marks:
  1: button "Print" | The billing report
  2: button "New Invoice" | Start a draft
```

```shot billing-new-form
open: #billing/invoices
as: admin
do:
  - click: button "New Invoice"
  - wait: button "Create Draft"
crop: modal
marks:
  1: css [role=dialog] input[name="from"] | The first day
  2: css [role=dialog] input[name="to"] | The last day
```

```shot billing-draft-dialog
open: #billing/invoices?open=8
as: admin
do:
  - wait: css [data-invoice-lines]
crop: modal
marks:
  1: button "Add Time" | Bring in more time
  2: button "Add Fixed Line" | Something with a set price
  3: button "Issue" | Gives it its number
```

```shot billing-payment-form
open: #billing/invoices?open=4
as: admin
do:
  - click: button "Record Payment"
  - wait: css [role=dialog] input[name="amount"]
crop: modal
marks:
  1: css [role=dialog] input[name="amount"] | What came in
```

```shot billing-rates-list
open: #billing/rates
as: admin
crop: #app-main
```

```shot billing-rates-dialog
open: #billing/rates?open=1
as: admin
do:
  - wait: css [data-client-rates] [data-rate]
crop: modal
marks:
  1: button "Edit Details" | The address and the e-mail
  2: button "Add Rate" | A new rate and its start day
```
