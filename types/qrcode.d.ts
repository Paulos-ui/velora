declare module "qrcode" {
  export function toDataURL(text:string,options:{errorCorrectionLevel:"M";width:number;margin:number}):Promise<string>;
}
