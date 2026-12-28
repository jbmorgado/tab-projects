// Accessibility driver for ONE pid (our isolated Brave). usage: ax <pid> dump [filter] | shortcut | window | act <substring> <AXAction> [role]
import Cocoa
let a=CommandLine.arguments;let app=AXUIElementCreateApplication(pid_t(a[1])!)
if !AXIsProcessTrusted(){print("NOT TRUSTED");exit(2)}
AXUIElementSetAttributeValue(app,"AXManualAccessibility" as CFString,kCFBooleanTrue)
func g(_ e:AXUIElement,_ k:String)->AnyObject?{var v:AnyObject?;AXUIElementCopyAttributeValue(e,k as CFString,&v);return v}
func s(_ e:AXUIElement,_ k:String)->String{(g(e,k) as? String) ?? ""}
func walk(_ e:AXUIElement,_ d:Int,_ f:(AXUIElement,Int)->Bool)->Bool{if f(e,d){return true};if d>25{return false};for c in (g(e,"AXChildren") as? [AXUIElement]) ?? []{if walk(c,d+1,f){return true}};return false}
func desc(_ e:AXUIElement)->String{var n:CFArray?;AXUIElementCopyActionNames(e,&n);return "\(s(e,"AXRole")) | \(s(e,"AXTitle")) | \(s(e,"AXDescription")) | \((n as? [String] ?? []).joined(separator:","))"}
// Chromium's vertical tabs offer no AXShowMenu on a group name, so click it with the real mouse, and put the pointer back.
func rightClick(_ e:AXUIElement)->Bool{var p=CGPoint.zero,z=CGSize.zero;guard let x=g(e,"AXPosition"),let y=g(e,"AXSize") else{return false}
 AXValueGetValue(x as! AXValue,.cgPoint,&p);AXValueGetValue(y as! AXValue,.cgSize,&z);NSRunningApplication(processIdentifier:pid_t(a[1])!)?.activate(options:[]);usleep(300000)
 let at=CGPoint(x:p.x+z.width/2,y:p.y+z.height/2),back=CGEvent(source:nil)!.location
 for t in [CGEventType.mouseMoved,.rightMouseDown,.rightMouseUp]{CGEvent(mouseEventSource:nil,mouseType:t,mouseCursorPosition:at,mouseButton:.right)!.post(tap:.cghidEventTap);usleep(100000)}
 CGWarpMouseCursorPosition(back);print("right-clicked",at);return true}
// The shortcut of the extension, Control+P, for this app only.
if a[2]=="shortcut"{for _ in 0..<20{if NSWorkspace.shared.frontmostApplication?.processIdentifier==pid_t(a[1])!{break}
  AXUIElementSetAttributeValue(app,"AXFrontmost" as CFString,kCFBooleanTrue);NSRunningApplication(processIdentifier:pid_t(a[1])!)?.activate(options:[]);RunLoop.current.run(until:Date().addingTimeInterval(0.2))};usleep(400000)
 for d in [true,false]{let e=CGEvent(keyboardEventSource:nil,virtualKey:35,keyDown:d)!;e.flags = .maskControl;e.postToPid(pid_t(a[1])!)};usleep(300000);exit(0)}
if a[2]=="window"{let ws=(CGWindowListCopyWindowInfo([.optionOnScreenOnly],kCGNullWindowID) as! [[String:Any]]).filter{($0["kCGWindowOwnerPID"] as? Int)==Int(a[1])!&&($0["kCGWindowLayer"] as? Int)==0}
 func w(_ x:[String:Any])->Double{(x["kCGWindowBounds"] as! [String:Any])["Width"] as! Double};if let m=ws.max(by:{w($0)<w($1)}){print(m["kCGWindowNumber"]!)};exit(0)}
if a[2]=="dump"{_=walk(app,0){e,d in let t=desc(e);if a.count<4||t.lowercased().contains(a[3].lowercased()){print(String(repeating:" ",count:d)+t)};return false}}
else{let ok=walk(app,0){e,_ in let t=s(e,"AXTitle")+"|"+s(e,"AXDescription");if t.contains(a[3])&&(a.count<6||s(e,"AXRole")==a[5]){if a[4]=="rightclick"{return rightClick(e)};let r=AXUIElementPerformAction(e,a[4] as CFString);print("did",a[4],"on",desc(e),"->",r.rawValue);return true};return false};if !ok{print("no match")}}
