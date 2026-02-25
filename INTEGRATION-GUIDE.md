# Fix: Airtable "Insufficient permissions to create new select option" (422 Error)

## Problem

When submitting the Power Session Intake form, Airtable returns:

```
Status: 422
Error: "Insufficient permissions to create new select option """
```

This happens because an empty string `""` is being sent to a **single-select** or **multi-select** field in the Airtable "Clients" table (base `appwmlJ3V5sB01BPf`). Airtable interprets `""` as a request to create a new dropdown option called `""`, which fails if the API token doesn't have Creator-level permissions.

## Root Cause

In the `submitForm` function (~line 989), form fields that are empty (no selection made) produce an empty string `""`. When this gets passed to `createAirtableRecord` (~line 920) and sent to the Airtable API, it triggers the 422 error.

## How to Apply the Fix

### Step 1: Identify Your Select Fields

Open your Airtable base (`appwmlJ3V5sB01BPf`) → "Clients" table, and note every field that has type **"Single select"** or **"Multiple select"**. Update the `SELECT_FIELDS` array in `airtable-select-field-fix.js` with these exact field names.

### Step 2: Add the Sanitize Function

Copy the `sanitizeAirtableFields` function from `airtable-select-field-fix.js` into your Power Session Intake `index.html`, inside the `<script>` tag, **before** the `createAirtableRecord` function.

### Step 3: Update `createAirtableRecord` (~line 920)

Add one line at the beginning of your existing `createAirtableRecord` function:

```javascript
// BEFORE (causes 422 error with empty select fields):
async function createAirtableRecord(tableName, fields) {
    const url = `https://api.airtable.com/v0/${AIRTABLE_BASE_ID}/${encodeURIComponent(tableName)}`;
    const response = await fetch(url, {
        method: 'POST',
        headers: { ... },
        body: JSON.stringify({ fields: fields })  // ← empty strings go through
    });
    ...
}

// AFTER (sanitized — empty select fields are omitted):
async function createAirtableRecord(tableName, fields) {
    const sanitizedFields = sanitizeAirtableFields(fields);  // ← ADD THIS LINE
    const url = `https://api.airtable.com/v0/${AIRTABLE_BASE_ID}/${encodeURIComponent(tableName)}`;
    const response = await fetch(url, {
        method: 'POST',
        headers: { ... },
        body: JSON.stringify({ fields: sanitizedFields })  // ← USE sanitizedFields
    });
    ...
}
```

### Step 4: Add Error Handling to `submitForm` (~line 989)

Wrap your Airtable call in a try/catch that displays field-level error info:

```javascript
// BEFORE:
async function submitForm() {
    const fields = { ... };
    await createAirtableRecord('Clients', fields);
}

// AFTER:
async function submitForm() {
    try {
        const fields = { ... };
        await createAirtableRecord('Clients', fields);
        // success handling...
    } catch (error) {
        console.error('[Form] Submission failed:', error.message);
        // Show the user which field caused the issue:
        alert('Submission error:\n\n' + error.message);
    }
}
```

### Step 5: Add Enhanced Error Parsing (from the fix file)

Replace the error handling in `createAirtableRecord` with the enhanced version from `airtable-select-field-fix.js`. This parses Airtable's error response to identify:
- The exact field name that caused the error
- The invalid option value that was sent
- Actionable guidance on how to fix it

## Quick Fix (Minimal Change)

If you want the absolute smallest change, just add this one function before `createAirtableRecord` and add one line inside it:

```javascript
function sanitizeAirtableFields(fields) {
    const sanitized = {};
    for (const [key, value] of Object.entries(fields)) {
        if (typeof value === 'string' && value.trim() === '') continue;
        if (Array.isArray(value)) {
            const filtered = value.filter(v => typeof v !== 'string' || v.trim() !== '');
            if (filtered.length === 0) continue;
            sanitized[key] = filtered;
        } else if (value != null) {
            sanitized[key] = value;
        }
    }
    return sanitized;
}
```

Then in `createAirtableRecord`, change:
```javascript
body: JSON.stringify({ fields: fields })
```
to:
```javascript
body: JSON.stringify({ fields: sanitizeAirtableFields(fields) })
```

This strips ALL empty string values from the submission — both select and non-select fields. Since text fields accept empty strings but don't require them, this is safe for all field types.

## Testing

After applying the fix:
1. Open browser DevTools (F12) → Console tab
2. Submit the form with some dropdown fields left empty
3. You should see log messages like: `[Airtable Sanitize] Omitting empty select field: "Session Type"`
4. The form should submit successfully without the 422 error
5. In Airtable, the omitted fields will appear as blank (not "")
