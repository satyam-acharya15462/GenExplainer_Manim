class ApiError extends Error{
  statuscode: number;
  success: boolean = false;
    constructor(
         message:string = "somthing went wrong",
         statuscode : number, 
         stack:string = "",
    ){
        super(message)
        this.statuscode = statuscode
        this.message = message
        this.success= false

        if(stack){
          this.stack = stack
        }else{
            Error.captureStackTrace(this,this.constructor)
        }
    }
}



export {ApiError}