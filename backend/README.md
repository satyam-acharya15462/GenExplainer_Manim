# CodeGrid Backend Documentation

This backend is built with **Hono** (running on **Bun**) and uses **LangChain + Google Gemini** with **Zod** structured outputs to generate animated lesson scripts and narration beats.

---

## API Entry & Routing Overview

1. **`src/index.ts`** creates the root Hono application and mounts `chatroute` (`src/routes/chatroute.ts`) under the `/api` prefix:
   ```ts
   app.route("/api", chatroute)
   ```
2. **`src/routes/chatroute.ts`** defines the `POST /test` endpoint, which resolves to **`POST /api/test`**.

---

## Route: `POST /api/test`

Generates a complete structured animated lesson (title, timed narration beats, concept explanation, and `manim-web` animation code) for a given topic, target language, and school standard.

### Request Validation (`AiPromptSchema`)

Requests are validated with `@hono/standard-validator` (`sValidator("json", AiPromptSchema)`) against the following Zod schema:

| Field | Type | Required | Description |
| :--- | :--- | :--- | :--- |
| `prompt` | `string` | Yes | The topic or question to explain (e.g., `"explain pythagoras theorm in 2 min"`). |
| `language` | `string` | Yes | Target language for the title, narration, and explanation (e.g., `"english"`). |
| `standard` | `string` | Yes | Target school grade/standard for the student (e.g., `"7"`). |

### Route Handler Flow (`src/routes/chatroute.ts`)

1. Validates the incoming JSON body using `AiPromptSchema`.
2. Extracts validated fields via `c.req.valid("json")`.
3. Calls `AI_Code_Explanation_API_Call(data.prompt, data.language, data.standard)` imported from `src/func/AI_Call_Gen_Text_API.ts`.
4. Returns the generated lesson object as JSON (`c.json(Aidata)`).

### Example Request

```json
{
	"prompt" : "explain pythagoras theorm in 2 min",
	"language":"english",
	"standard":"7"
}
```

### Example Response (`200 OK`)

```json
{
	"title": "Pythagoras Theorem",
	"beats": [
		{
			"narration": "Hello students! Today we will learn about a very famous rule in geometry called the Pythagoras Theorem.",
			"pauseAfterMs": 1000,
			"lang": "en-IN"
		},
		{
			"narration": "This theorem works only on a right angled triangle, which is a triangle with one ninety degree angle.",
			"pauseAfterMs": 1200,
			"lang": "en-IN"
		},
		{
			"narration": "The longest side opposite to the right angle is called the hypotenuse.",
			"pauseAfterMs": 1000,
			"lang": "en-IN"
		},
		{
			"narration": "The theorem states that the square of the hypotenuse is equal to the sum of the squares of the other two sides.",
			"pauseAfterMs": 1500,
			"lang": "en-IN"
		},
		{
			"narration": "In simple words, a squared plus b squared equals c squared. Let us remember this magic formula always!",
			"pauseAfterMs": 1000,
			"lang": "en-IN"
		}
	],
	"explanation": "This lesson explains the Pythagoras theorem for class 7 students using simple English narration and animated geometric shapes.",
	"code": "const sq = new M.Square({ sideLength: 2 }); await scene.play(new M.Create(sq)); await scene.wait(d * 0.4); const circ = new M.Circle({ radius: 1.5 }); await scene.play(new M.Transform(sq, circ)); await scene.wait(d * 0.3); await scene.play(new M.FadeOut(circ));"
}
```

---

## Core Function: `AI_Code_Explanation_API_Call` (`src/func/AI_Call_Gen_Text_API.ts`)

`AI_Code_Explanation_API_Call(prompt: string, language: string, standard: string)` is the primary lesson-generation engine imported by `src/routes/chatroute.ts`. It orchestrates schema definition, prompt construction, structured LLM output, and code validation through a LangChain runnable pipeline (`lessonchain`).

### 1. Output Schemas (Zod)

The function defines two Zod schemas to enforce the structure of the AI response:

- **`BeatSchema`** (represents one spoken segment in the lesson):
  - `narration` (`string`): 1–4 spoken sentences in the target language formatted as pure speech (no LaTeX or math symbols like `√` or `²`; formulas are written as spoken words).
  - `pauseAfterMs` (`number`): Silence duration after the beat in milliseconds (`300`–`1500`).
  - `lang` (`string`): BCP-47 language code matching the chosen language from the supported options:
    - Hindi: `hi-IN`, English: `en-IN`, Bengali: `bn-IN`, Tamil: `ta-IN`, Telugu: `te-IN`, Kannada: `kn-IN`, Malayalam: `ml-IN`, Marathi: `mr-IN`, Gujarati: `gu-IN`, Punjabi: `pa-IN`, Odia: `od-IN`.

- **`lessonSchema`** (top-level response object, inferred as `type lesson`):
  - `title` (`string`): Title of the lesson in the target language.
  - `beats` (`BeatSchema[]`): Array of `4` to `8` beats ordered sequentially for teaching.
  - `explanation` (`string`): Written explanation of the concept for which the `manim-web` code was generated, in the requested language and script.
  - `code` (`string`): Body of an `async (scene, d, M) => { ... }` `manim-web` plugin function (no imports, function wrapper, markdown fences, exports, comments, or extra spaces).

### 2. Prompt Construction (`AIprompt`)

Uses `ChatPromptTemplate.fromMessages` with a **system** message and a **human** message:

- **System message** instructs the model to act as an Indian school teacher for `{standard}` writing in `{language}` and enforces:
  - Splitting the lesson into 4–8 single-idea beats.
  - Spoken-word TTS narration.
  - `code` written as the body of `async (scene, d, M) => { ... }`, where `d` is the audio duration in seconds and wait/animation fractions add up to at most `0.9`.
  - Self-contained code with no `import`, `fetch`/network calls, `document`/`window`, or `eval`.
  - Strict usage of `API_REFERENCE` (`M.Circle`, `M.Square`, `M.Create`, `M.FadeOut`, `M.Transform`, `scene.play`, `scene.wait`) guided by `EXAMPLE_BEAT`.
- **Human message**: `Explain this concept: {topic}`.

### 3. Model & Structured Output (`model` & `structured`)

- Initializes `ChatGoogleGenerativeAI` with:
  - `model`: `"gemini-3.5-flash-lite"`
  - `temperature`: `0`
  - `maxOutputTokens`: `10000`
  - `apiKey`: `process.env.GOOGLE_API_KEY`
- Attaches `lessonSchema` via `model.withStructuredOutput(lessonSchema, { method: "jsonSchema" })` so the model outputs JSON matching `lessonSchema`.

### 4. Code Safety & Syntax Validation (`validateLesson`)

Runs as a `RunnableLambda` immediately after `structured`:

1. **Markdown Fence Cleanup**: Strips leading/trailing markdown fences (```` ```js ````, ```` ```javascript ````, ```` ```ts ````, ```` ``` ````) and trims `lesson.code`.
2. **Forbidden Keyword Check**: Tests `code` against the `FORBIDEN` regex:
   `/\b(import|export|require|module|process|global|window|document|fetch|XMLHttpRequest|localStorage|eval|postMessage|WebSocket)\b/`
   If matched, throws `new ApiError("Forbidden keyword found in generating the code", 505)` (using `ApiError` from `src/utils/ApiError.ts`).
3. **Syntax Check**: Compiles `code` with `new AsyncFunction("scene", "d", "M", code)`. If parsing fails, throws `new ApiError(\`generated code has a syntax error : ${error}\`, 505)`.
4. Returns `{ ...lesson, code }`.

### 5. Error-Correction Stage (`HandleError`) & Pipeline Execution

- **`HandleError`** runs as the final `RunnableLambda` in `lessonchain`:
  ```ts
  const lessonchain = AIprompt
    .pipe(structured)
    .pipe(new RunnableLambda({ func: validateLesson }))
    .pipe(new RunnableLambda({ func: HandleError }))
  ```
  It is designed to detect an `ApiError`, send the error details through a secondary debugging prompt (`fixAIError`) piped into `structured` and `validateLesson` (`correctionChain`), and otherwise return the validated `lesson` as-is.
  *(Note: In the current implementation, `validateLesson` `throw`s `ApiError` rather than returning it, and `HandleError` checks `typeof lesson === typeof ApiError` instead of `lesson instanceof ApiError`, so validation errors currently bubble out to the route rather than invoking `correctionChain`.)*
- Finally, `AI_Code_Explanation_API_Call` invokes `lessonchain.invoke({ topic: prompt, language, standard, apiReference: API_REFERENCE, exampleBeat: EXAMPLE_BEAT })` and returns the resulting lesson object.
