import * as mongoose from "mongoose"
import { maxLength, minLength } from "zod"
import { required } from "zod/mini"

const UserSchema = new mongoose.Schema({
  userName: {
    require : true,
    minLength : 4,
    type : String
  },
  email: {
    type : String,
    require : true , 
    match: [/@/, 'The email field must include the "@" character.']
  },
  password : {
    type : String,
    require:true,
    minLength : 4,
    maxLength : 32
  }
} , {timestamps:true})

const User =  mongoose.model("User" , UserSchema)

export default User