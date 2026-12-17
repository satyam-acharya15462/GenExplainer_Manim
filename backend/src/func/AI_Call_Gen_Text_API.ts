import "dotenv/config" 
import { ChatPromptTemplate } from "@langchain/core/prompts"
import { RunnableLambda } from "@langchain/core/runnables";
import {ChatGoogleGenerativeAI } from "@langchain/google-genai"
import * as z from "zod"
import { ApiError } from "../utils/ApiError";


const AI_Code_Explanation_API_Call = async(prompt : string , language : string , standard : string) =>{
  // created the schema for the beats used in the lessonSchema
  const BeatSchema = z.object({
    narration: z
    .string()
    .describe(`1-4 spoken sentences in the targated language . pure speech : no Latex , no symbols like √ or ² : write formulas as spoke words`),
    pauseAfterMs : z
    .number()
    .describe(`silenc after this beat in milliseconds , 300-1500.`),
    lang:z
    .string()
    .describe("(hindi : hi-IN , english : en-IN , Bengali : bn-IN , Tamil : ta-IN , Telugu : te-IN , Kannada : kn-IN , Malayalam : ml-IN , Marathi : mr-IN , Gujarati : gu-IN , Punjabi :pa-IN , Odia : od-IN) from these options you have to select one value for the language you have choosen for the explanation and narration make sure this field contain only the value from the choosen options")
})

// main schema used in the ai model to generated structure output
      const lessonSchema = z.object({
        title : z.string().describe(`title of the lesson in the target language`),
        beats  : z.array(BeatSchema).describe(`4 to 8 beats , in teaching order`),
        explanation :z.string().describe(`explain the concept for which you have written the manim code make sure the explanation is in the language of the lesson provided by the user in the same script of the lesson`),
        code :z.string().describe(`body of an async js function with params (scene , d , M). no imports  , no function wrapper ,  no markdown fences , no export , no comments , no extra spaces it should be a manim-web based plugin function`),
      })
// type of the lesson used in 
type lesson  = z.infer<typeof lessonSchema>
// prompt template 
 const API_REFERENCE = `
M is the manim-web namespace. Use ONLY these:
- Shapes: new M.Circle({ radius }), new M.Square({ sideLength })
- Animations: new M.Create(obj), new M.FadeOut(obj), new M.Transform(a, b)
- Play: await scene.play(animation)
- Wait: await scene.wait(seconds)
VERIFY: option name for animation duration (duration? runTime?) -> add here
VERIFY: more classes (Line, Polygon, Text, MathTex, FadeIn, ...) -> add here
`;
 
const EXAMPLE_BEAT = `
const sq = new M.Square({ sideLength: 2 });
await scene.play(new M.Create(sq));
await scene.wait(d * 0.5);
await scene.play(new M.FadeOut(sq));
`;

 const AIprompt = ChatPromptTemplate.fromMessages(
    [
    [
      "system" , 
`You are a teacher for Indian school students , of any standard if not give if given {standard} who writes short animated lessons.
Write all narration and captions in {language}.
 
Output rules:
- Split the lesson into 4-8 beats. Each beat = one idea.
- "narration" is spoken aloud by a TTS voice: short sentences, spoken-word formulas.
- "code" is the BODY of: async (scene, d, M) => {{ ... }}
  * d = seconds of audio for this beat. You do NOT know d in advance, so
    express every wait/duration as a fraction of d (for example d * 0.3).
    The fractions in one beat must add up to at most 0.9.
  * Every beat must be self-contained: do not use variables from earlier beats.
  * No imports, no fetch/network, no document/window, no eval.
  * Use only the API below.
 
API:
{apiReference}
 
Example of a valid "code" value:
{exampleBeat}
`
    ] , 
    [
      "human" , `Explain this concept: {topic}`
    ]
  ]
)

// created the model for the work

    const model = new ChatGoogleGenerativeAI({
         model: "gemini-3.5-flash-lite",
         temperature: 0,
         maxOutputTokens: 10000,
         apiKey: process.env.GOOGLE_API_KEY,
     })

// explaining the structure of the prompt 

const structured = model.withStructuredOutput(lessonSchema, {
    method: "jsonSchema"
  })
// check if the code has any error 
function validateLesson(lesson: lesson) {
  const code = lesson.code.replace(/^```(?:js|javascript|ts)?\n?|```$/g, "").trim();
  const AsyncFunction = Object.getPrototypeOf(async function(){}).constructor
const FORBIDEN = /\b(import|export|require|module|process|global|window|document|fetch|XMLHttpRequest|localStorage|eval|postMessage|WebSocket)\b/;
if(FORBIDEN.test(code)){
  throw new ApiError("Forbidden keyword found in generating the code", 505)
  }
  try {
    new AsyncFunction("scene" , "d" , "M" , code)
  } catch (error) {
    throw new ApiError(`generated code has a syntax error : ${error}` , 505)
  }
return{...lesson , code}
}


// handle the error in the code

const HandleError = async (lesson : Awaited<ReturnType<typeof validateLesson>> | ApiError) => {
   if(typeof lesson === typeof ApiError){
    const fixAIError = ChatPromptTemplate.fromMessages([["system" ,`
      You are an expert software engineer and debugging assistant.

Your task is to analyze the provided error message, identify its root cause, and fix the issue in the given code.
Instructions

    Analyze the Error: Carefully read the complete error message, stack trace, and relevant context.

    Identify the Root Cause: Determine exactly why the error is occurring. Do not make assumptions without evidence.

    Inspect the Code: Examine the provided code to locate the source of the problem.

    Implement the Fix: Provide a corrected version of the code that resolves the error.

    Preserve Existing Functionality: Do not unnecessarily rewrite, remove, or modify unrelated code, logic, functions, or architecture.

    Follow Best Practices: Ensure the solution follows the language/framework conventions and maintains type safety, readability, and maintainability.

    Handle Related Issues: Check whether the error reveals any additional problems that could cause the same functionality to fail.

    Avoid Guesswork: If the provided information is insufficient to identify the root cause, explicitly state what additional information is required instead of inventing a solution.

Expected Output

    Error Analysis: Explain what the error means.

    Root Cause: Identify the exact reason behind the error.

    Solution: Provide the corrected code.

    Explanation: Briefly explain what you changed and why.

    Verification: Explain how to verify that the fix works.

Important Rules

    Do not provide superficial workarounds when a proper fix is possible.

    Do not introduce unnecessary dependencies.

    Do not change unrelated functionality.

    Do not claim that the error is fixed unless the solution addresses the identified root cause.

    Prioritize minimal, reliable, production-quality fixes.

      ` ], ["human",`
Error Message / Stack Trace:
{error_message}

`]])

 const input = {
  error_message : lesson
 }

 const correctionChain = fixAIError.pipe(structured).pipe(new RunnableLambda({func : validateLesson}))

 return correctionChain.invoke(input)
   }
   else{
    return lesson
   }
}


// executing the chian of code
   const lessonchain  = AIprompt.pipe(structured).pipe(new RunnableLambda({func : validateLesson})).pipe(new RunnableLambda({func : HandleError}))

   const input = {
    topic : prompt,
    language : language,
    standard : standard
   }


   return lessonchain.invoke({...input , apiReference : API_REFERENCE , exampleBeat : EXAMPLE_BEAT })
}



export default AI_Code_Explanation_API_Call


