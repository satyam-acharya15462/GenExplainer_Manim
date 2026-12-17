import { Hono } from 'hono'
const app = new Hono()
import chatroute from "../src/routes/chatroute"

app.route("/api" , chatroute)


export default app
