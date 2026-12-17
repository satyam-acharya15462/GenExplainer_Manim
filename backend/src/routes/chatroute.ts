import {Hono} from "hono"
import AI_Code_Explanation_API_Call from "../func/AI_Call_Gen_Text_API"
import { sValidator } from "@hono/standard-validator"
import * as z from "zod"

const app  = new Hono()

const AiPromptSchema = z.object({
    prompt : z.string() , 
    language : z.string(),
    standard : z.string()
})

app.post("/test" , sValidator("json" , AiPromptSchema) , async (c) =>{
    const data = c.req.valid("json")
    const Aidata = await AI_Code_Explanation_API_Call(data.prompt , data.language , data.standard)
    return c.json(Aidata)
})


export default app 