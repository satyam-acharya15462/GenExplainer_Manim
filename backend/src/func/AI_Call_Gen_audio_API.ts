import 'dotenv/config'
import * as sm from 'sarvamai'

const client  =  new sm.SarvamAIClient({
  apiSubscriptionKey : process.env.SARVAM_API_KEY
})

type Lang = "hi-IN" | "en-IN"| "bn-IN"| "ta-IN"| "te-IN"| "kn-IN"| "ml-IN"| "mr-IN"| "gu-IN"| "pa-IN"| "od-IN";
const Audio_Generator_API_Call = async (narration : Array<string>, lang : Lang) => {
try {
 
} catch (error) {
  throw new Error(`${error}`)
}
}