/**
 * Airtable Select Field Validation Fix
 * =====================================
 * Fixes: "Insufficient permissions to create new select option ''" (422 error)
 *
 * Root Cause: When a single-select or multi-select field receives an empty string (""),
 * Airtable interprets it as a request to CREATE a new option called "". If the API token
 * lacks "Creator" permissions, this fails with a 422 error.
 *
 * Solution: Sanitize all select fields before submission — remove empty strings entirely
 * so Airtable leaves those fields blank (null) instead of trying to create a new option.
 *
 * HOW TO APPLY THIS FIX:
 * -----------------------
 * 1. Add the SELECT_FIELDS array (below) listing all single-select and multi-select
 *    field names in your Airtable "Clients" table.
 * 2. Replace your existing createAirtableRecord function with the one below.
 * 3. Update your submitForm function to use sanitizeAirtableFields before submission.
 *
 * Base: appwmlJ3V5sB01BPf | Table: Clients
 */

// ============================================================================
// STEP 1: Define which fields in your Airtable "Clients" table are select fields
// ============================================================================
// Add ALL single-select and multi-select field names from your Clients table here.
// You can find these in Airtable by clicking on a field header → "Customize field type"
// and checking if it says "Single select" or "Multiple select".
//
// Example — update these to match YOUR actual Airtable field names:
const SELECT_FIELDS = [
    // Single-select fields (examples — replace with your actual field names):
    'Status',
    'Session Type',
    'Referral Source',
    'Industry',
    'Company Size',
    'Priority',
    'Payment Status',
    'Preferred Time',
    'Timezone',

    // Multi-select fields (examples — replace with your actual field names):
    'Areas of Interest',
    'Goals',
    'Services Needed',
    'Challenges',
    'Tags'
];

// ============================================================================
// STEP 2: Sanitize function — strips empty strings from select fields
// ============================================================================

/**
 * Sanitizes Airtable record fields before submission.
 * - Removes empty string values from known select fields (prevents 422 errors)
 * - Filters empty strings from multi-select arrays
 * - Preserves all other fields unchanged
 *
 * @param {Object} fields - The Airtable fields object to sanitize
 * @param {string[]} selectFieldNames - Array of field names that are select/multi-select
 * @returns {Object} Sanitized fields object safe for Airtable submission
 */
function sanitizeAirtableFields(fields, selectFieldNames = SELECT_FIELDS) {
    const sanitized = {};

    for (const [fieldName, value] of Object.entries(fields)) {
        const isSelectField = selectFieldNames.includes(fieldName);

        if (isSelectField) {
            // Handle single-select: skip empty strings entirely (Airtable will leave it blank)
            if (typeof value === 'string') {
                if (value.trim() === '') {
                    // OMIT this field — don't send empty string to select field
                    console.log(`[Airtable Sanitize] Omitting empty select field: "${fieldName}"`);
                    continue;
                }
                sanitized[fieldName] = value;
            }
            // Handle multi-select (array): filter out empty strings
            else if (Array.isArray(value)) {
                const filtered = value.filter(v => typeof v === 'string' && v.trim() !== '');
                if (filtered.length > 0) {
                    sanitized[fieldName] = filtered;
                } else {
                    // All values were empty — omit the field entirely
                    console.log(`[Airtable Sanitize] Omitting empty multi-select field: "${fieldName}"`);
                    continue;
                }
            }
            // Null/undefined — omit
            else if (value == null) {
                continue;
            }
            else {
                sanitized[fieldName] = value;
            }
        } else {
            // Non-select fields: pass through as-is (but still skip null/undefined)
            if (value != null) {
                sanitized[fieldName] = value;
            }
        }
    }

    return sanitized;
}

// ============================================================================
// STEP 3: Enhanced createAirtableRecord with field-level error handling
// ============================================================================

/**
 * Creates a record in Airtable with automatic select field sanitization
 * and detailed field-level error reporting.
 *
 * REPLACE your existing createAirtableRecord function (~line 920) with this one.
 * Make sure to update AIRTABLE_API_KEY with your actual API key variable name.
 *
 * @param {string} tableName - The Airtable table name (e.g., "Clients")
 * @param {Object} fields - The fields to submit
 * @returns {Promise<Object>} The created record from Airtable
 */
async function createAirtableRecord(tableName, fields) {
    const AIRTABLE_BASE_ID = 'appwmlJ3V5sB01BPf';
    // IMPORTANT: Replace this with your actual API key variable:
    const AIRTABLE_API_KEY = typeof AIRTABLE_TOKEN !== 'undefined' ? AIRTABLE_TOKEN : AIRTABLE_API_KEY_VAR;

    // Sanitize fields to prevent empty select field errors
    const sanitizedFields = sanitizeAirtableFields(fields);

    // Log what's being sent (for debugging — remove in production if desired)
    console.log('[Airtable] Submitting to table:', tableName);
    console.log('[Airtable] Sanitized fields:', JSON.stringify(sanitizedFields, null, 2));

    const url = `https://api.airtable.com/v0/${AIRTABLE_BASE_ID}/${encodeURIComponent(tableName)}`;

    try {
        const response = await fetch(url, {
            method: 'POST',
            headers: {
                'Authorization': `Bearer ${AIRTABLE_API_KEY}`,
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                fields: sanitizedFields
            })
        });

        const responseData = await response.json();

        if (!response.ok) {
            // Enhanced error handling: identify the specific field that caused the error
            const errorMessage = responseData.error?.message || 'Unknown error';
            const errorType = responseData.error?.type || 'UNKNOWN';

            console.error(`[Airtable Error] Status: ${response.status}`);
            console.error(`[Airtable Error] Type: ${errorType}`);
            console.error(`[Airtable Error] Message: ${errorMessage}`);

            // Parse the error message to identify the problematic field
            const fieldMatch = errorMessage.match(/field "([^"]+)"/i);
            const optionMatch = errorMessage.match(/select option "([^"]*)"/i);

            let debugInfo = `Airtable API Error (${response.status}): ${errorMessage}`;

            if (fieldMatch) {
                debugInfo += `\n→ Problematic field: "${fieldMatch[1]}"`;
            }
            if (optionMatch) {
                debugInfo += `\n→ Invalid option value: "${optionMatch[1]}"`;
            }

            // If it's a select field permission error, provide actionable guidance
            if (response.status === 422 && errorMessage.includes('select option')) {
                debugInfo += '\n\n🔧 FIX: This field is a single-select or multi-select in Airtable.';
                debugInfo += '\nThe value being sent is not a valid option in the dropdown.';
                debugInfo += '\nEither:';
                debugInfo += '\n  1. Add the value as an option in Airtable, or';
                debugInfo += '\n  2. Add this field name to the SELECT_FIELDS array in airtable-select-field-fix.js';

                // Log all submitted fields to help identify which one caused the issue
                console.error('[Airtable Debug] All submitted fields:');
                for (const [key, val] of Object.entries(sanitizedFields)) {
                    console.error(`  "${key}": ${JSON.stringify(val)}`);
                }
            }

            // Show user-friendly error
            const error = new Error(debugInfo);
            error.status = response.status;
            error.airtableError = responseData.error;
            error.submittedFields = sanitizedFields;
            throw error;
        }

        console.log('[Airtable] Record created successfully:', responseData.id);
        return responseData;

    } catch (error) {
        if (error.status) {
            // Re-throw Airtable API errors (already formatted above)
            throw error;
        }
        // Network or other errors
        console.error('[Airtable] Network error:', error.message);
        throw new Error(`Failed to connect to Airtable: ${error.message}`);
    }
}

// ============================================================================
// STEP 4: Updated submitForm function with validation
// ============================================================================

/**
 * Example of how to update your submitForm function (~line 989).
 *
 * ADD the sanitization call before creating the Airtable record.
 * The key change is wrapping the submission in try/catch and displaying
 * field-specific errors to help with debugging.
 *
 * Adapt this to match YOUR form's actual field names and DOM structure.
 */
async function submitForm() {
    try {
        // Disable submit button to prevent double-submission
        const submitBtn = document.querySelector('button[type="submit"], .submit-btn, #submitBtn');
        if (submitBtn) {
            submitBtn.disabled = true;
            submitBtn.textContent = 'Submitting...';
        }

        // Collect form field values (REPLACE with your actual form field collection logic)
        // This is an example — your actual code collects fields from the DOM
        const fields = {
            // Text fields (these pass through unchanged):
            // 'Name': document.getElementById('name')?.value || '',
            // 'Email': document.getElementById('email')?.value || '',
            // 'Company': document.getElementById('company')?.value || '',
            // 'Phone': document.getElementById('phone')?.value || '',

            // Select fields (these are sanitized to prevent 422 errors):
            // 'Session Type': document.getElementById('sessionType')?.value || '',
            // 'Referral Source': document.getElementById('referralSource')?.value || '',
            // 'Industry': document.getElementById('industry')?.value || '',
            // 'Areas of Interest': getMultiSelectValues('areasOfInterest'),  // for multi-select
        };

        // IMPORTANT: The sanitization happens automatically inside createAirtableRecord.
        // But you can also pre-validate here for a better user experience:
        const emptySelectFields = [];
        for (const fieldName of SELECT_FIELDS) {
            if (fieldName in fields) {
                const val = fields[fieldName];
                if (val === '' || (Array.isArray(val) && val.every(v => v === ''))) {
                    emptySelectFields.push(fieldName);
                }
            }
        }
        if (emptySelectFields.length > 0) {
            console.log('[Form] The following select fields are empty and will be omitted:',
                emptySelectFields.join(', '));
        }

        // Submit to Airtable — sanitization and error handling are built in
        const record = await createAirtableRecord('Clients', fields);

        // Success!
        console.log('[Form] Successfully submitted! Record ID:', record.id);
        // Show success message (adapt to your UI):
        // showSuccessMessage('Form submitted successfully!');

    } catch (error) {
        console.error('[Form] Submission failed:', error.message);

        // Display the error to the user with field-level detail
        // Adapt this to match your UI's error display mechanism:
        const errorContainer = document.querySelector('.error-message, #errorMessage, .form-error');
        if (errorContainer) {
            errorContainer.textContent = error.message;
            errorContainer.style.display = 'block';
        } else {
            alert('Form submission failed:\n\n' + error.message);
        }

        // Re-enable submit button
        const submitBtn = document.querySelector('button[type="submit"], .submit-btn, #submitBtn');
        if (submitBtn) {
            submitBtn.disabled = false;
            submitBtn.textContent = 'Submit';
        }
    }
}

// ============================================================================
// UTILITY: Helper to get multi-select values from checkboxes or multi-select inputs
// ============================================================================

/**
 * Collects values from a group of checkboxes (for multi-select Airtable fields).
 * Empty/unchecked values are automatically excluded.
 *
 * @param {string} name - The name attribute of the checkbox group
 * @returns {string[]} Array of selected values (empty strings filtered out)
 */
function getMultiSelectValues(name) {
    const checkboxes = document.querySelectorAll(`input[name="${name}"]:checked`);
    return Array.from(checkboxes)
        .map(cb => cb.value)
        .filter(v => v.trim() !== '');
}
