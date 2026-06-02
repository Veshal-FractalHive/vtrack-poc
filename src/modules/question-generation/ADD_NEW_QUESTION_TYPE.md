# Adding a New Question Type

This guide explains the step-by-step process for introducing a new question type (e.g., "Fill in the Blanks", "Match the Following", "Graph-based Questions") to the system.

## 1. Define the Constant

Add your new question type to the module's constants file.

**File:** `src/modules/question-generation/constants.ts`

- **`QUESTION_TYPES`**: Add a short slug (e.g., `FILL_IN_THE_BLANKS: 'fill-in-the-blanks'`).
- **`QUESTION_TYPES_CONFIG`**: Add a detailed configuration object including:
  - `type`: The slug you defined above.
  - `description`: A clear explanation for the LLM.
  - `prompt`: Specific instructions for the AI on how to generate this type.
  - `exampleFormat`: A JSON sample showing exactly how the `data` object should look.

## 2. Update Type Definitions

Ensure the system handles the new type with full type safety.

**File:** `src/modules/question-generation/types.ts`

- Update the `GeneratedQuestion` union type to include your new slug in the `type` field.
- If the `data` structure is unique, define a new interface and update the union.

## 3. Implement Validation & Fixing

Add logic to sanitize and validate the LLM's output for this new type.

**File:** `src/modules/question-generation/validation.ts`

- Update the `createQuestionSchema` or `updateQuestionSchema` to include the new type in the `discriminatedUnion`.

## 4. Update Database Schema

The core system needs to know how to store the new type.

**File:** `src/models/db/questions-model.ts`

- Ensure the `type` enum in the Mongoose schema allows the new string.
- If there are specific sub-document validations, add them to the `data` path.

## 5. (Optional) Adjust Subject Distribution

If the new type should be naturally more frequent for certain subjects (e.g., "Graph" for Math).

**File:** `src/modules/question-generation/constants.ts`

- Update the `SUBJECTS` object's `questionTypeDistribution` for the relevant subject.

## 6. Frontend Integration

Finally, create a renderer for the new question type in the frontend repository:

- **Teacher UI**: A component to preview/edit the new format.
- **Student UI**: A component to interact with and answer the new question type.
