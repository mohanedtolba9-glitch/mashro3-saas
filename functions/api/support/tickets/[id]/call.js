import {customerCallContext,getCallState,postCallAction} from "../../../_call.js";
export async function onRequestGet({request,env,params}){const ctx=await customerCallContext(request,env,params.id);if(ctx.error)return ctx.error;return getCallState(env,ctx);}
export async function onRequestPost({request,env,params}){const ctx=await customerCallContext(request,env,params.id);if(ctx.error)return ctx.error;return postCallAction(request,env,ctx);}
