// Accessibility driver for ONE pid (our isolated Brave). usage: ax <pid> dump [filter] | act <substring> <AXAction> [role]
import Cocoa
let a=CommandLine.arguments;let app=AXUIElementCreateApplication(pid_t(a[1])!)
if !AXIsProcessTrusted(){print("NOT TRUSTED");exit(2)}
AXUIElementSetAttributeValue(app,"AXManualAccessibility" as CFString,kCFBooleanTrue)
func g(_ e:AXUIElement,_ k:String)->AnyObject?{var v:AnyObject?;AXUIElementCopyAttributeValue(e,k as CFString,&v);return v}
func s(_ e:AXUIElement,_ k:String)->String{(g(e,k) as? String) ?? ""}
func walk(_ e:AXUIElement,_ d:Int,_ f:(AXUIElement,Int)->Bool)->Bool{if f(e,d){return true};if d>25{return false};for c in (g(e,"AXChildren") as? [AXUIElement]) ?? []{if walk(c,d+1,f){return true}};return false}
func desc(_ e:AXUIElement)->String{var n:CFArray?;AXUIElementCopyActionNames(e,&n);return "\(s(e,"AXRole")) | \(s(e,"AXTitle")) | \(s(e,"AXDescription")) | \((n as? [String] ?? []).joined(separator:","))"}
if a[2]=="dump"{_=walk(app,0){e,d in let t=desc(e);if a.count<4||t.lowercased().contains(a[3].lowercased()){print(String(repeating:" ",count:d)+t)};return false}}
else{let ok=walk(app,0){e,_ in let t=s(e,"AXTitle")+"|"+s(e,"AXDescription");if t.contains(a[3])&&(a.count<6||s(e,"AXRole")==a[5]){let r=AXUIElementPerformAction(e,a[4] as CFString);print("did",a[4],"on",desc(e),"->",r.rawValue);return true};return false};if !ok{print("no match")}}
