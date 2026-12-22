import {ImageResponse} from "next/og";
export const size={width:64,height:64};export const contentType="image/png";
export default function Icon(){return new ImageResponse(<div style={{display:"flex",alignItems:"center",justifyContent:"center",width:"100%",height:"100%",background:"#087d56",color:"white",borderRadius:15,fontSize:38,fontWeight:800}}>E</div>,size)}
