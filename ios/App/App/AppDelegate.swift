import UIKit
import Capacitor
import PushKit
import CallKit
import AVFAudio

@UIApplicationMain
class AppDelegate: UIResponder, UIApplicationDelegate {

    var window: UIWindow?

    func application(_ application: UIApplication, didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
        KonektCallCoordinator.shared.startVoipRegistration()
        return true
    }

    func applicationWillResignActive(_ application: UIApplication) {
        // Sent when the application is about to move from active to inactive state. This can occur for certain types of temporary interruptions (such as an incoming phone call or SMS message) or when the user quits the application and it begins the transition to the background state.
        // Use this method to pause ongoing tasks, disable timers, and invalidate graphics rendering callbacks. Games should use this method to pause the game.
    }

    func applicationDidEnterBackground(_ application: UIApplication) {
        // Use this method to release shared resources, save user data, invalidate timers, and store enough application state information to restore your application to its current state in case it is terminated later.
        // If your application supports background execution, this method is called instead of applicationWillTerminate: when the user quits.
    }

    func applicationWillEnterForeground(_ application: UIApplication) {
        // Called as part of the transition from the background to the active state; here you can undo many of the changes made on entering the background.
    }

    func applicationDidBecomeActive(_ application: UIApplication) {
        // Restart any tasks that were paused (or not yet started) while the application was inactive. If the application was previously in the background, optionally refresh the user interface.
    }

    func applicationWillTerminate(_ application: UIApplication) {
        // Called when the application is about to terminate. Save data if appropriate. See also applicationDidEnterBackground:.
    }

    func application(_ application: UIApplication,
                     configurationForConnecting connectingSceneSession: UISceneSession,
                     options: UIScene.ConnectionOptions) -> UISceneConfiguration {
        let config = UISceneConfiguration(name: "Default Configuration",
                                          sessionRole: connectingSceneSession.role)
        config.delegateClass = SceneDelegate.self
        return config
    }
}

/// iOS requires every PushKit VoIP push to be reported to CallKit promptly.
/// The backend must send only genuine, currently pending call invitations here.
final class KonektCallCoordinator: NSObject, PKPushRegistryDelegate, CXProviderDelegate {
    static let shared = KonektCallCoordinator()
    private let provider = CXProvider(configuration: {
        let config = CXProviderConfiguration(localizedName: "Konekt+")
        config.supportsVideo = true
        config.maximumCallsPerCallGroup = 1
        config.supportedHandleTypes = [.generic]
        config.includesCallsInRecents = false
        return config
    }())
    private var registry: PKPushRegistry?
    private var callUUIDs: [String: UUID] = [:]

    private override init() { super.init(); provider.setDelegate(self, queue: nil) }

    func startVoipRegistration() {
        guard registry == nil else { return }
        let value = PKPushRegistry(queue: .main)
        value.delegate = self
        value.desiredPushTypes = [.voIP]
        registry = value
    }

    func pushRegistry(_ registry: PKPushRegistry, didUpdate pushCredentials: PKPushCredentials, for type: PKPushType) {
        guard type == .voIP else { return }
        let token = pushCredentials.token.map { String(format: "%02x", $0) }.joined()
        UserDefaults.standard.set(token, forKey: "konekt.pendingVoipToken")
        NotificationCenter.default.post(name: .konektVoipToken, object: token)
    }

    func pushRegistry(_ registry: PKPushRegistry, didInvalidatePushTokenFor type: PKPushType) {
        UserDefaults.standard.removeObject(forKey: "konekt.pendingVoipToken")
    }

    func pushRegistry(_ registry: PKPushRegistry, didReceiveIncomingPushWith payload: PKPushPayload, for type: PKPushType, completion: @escaping () -> Void) {
        let data = payload.dictionaryPayload
        let callId = data["call_id"] as? String ?? ""
        let ticket = data["ticket"] as? String ?? ""
        guard type == .voIP, !callId.isEmpty, !ticket.isEmpty else { completion(); return }
        let uuid = UUID()
        callUUIDs[callId] = uuid
        let update = CXCallUpdate()
        update.remoteHandle = CXHandle(type: .generic, value: (data["caller_name"] as? String).flatMap { $0.isEmpty ? nil : $0 } ?? "Konekt+")
        update.localizedCallerName = data["caller_name"] as? String ?? "Konekt+"
        update.hasVideo = (data["call_type"] as? String) == "video"
        update.supportsHolding = false
        update.supportsGrouping = false
        update.supportsUngrouping = false
        provider.reportNewIncomingCall(with: uuid, update: update) { error in
            completion()
            if let error {
                NSLog("Konekt CallKit report failed: %@", error.localizedDescription)
                self.callUUIDs.removeValue(forKey: callId)
                return
            }
            self.verifyCallTicket(ticket) { valid in
                guard valid else {
                    self.provider.reportCall(with: uuid, endedAt: Date(), reason: .failed)
                    self.callUUIDs.removeValue(forKey: callId)
                    return
                }
                UserDefaults.standard.set(["callId": callId, "ticket": ticket, "action": "incoming"], forKey: "konekt.pendingCallAction")
                NotificationCenter.default.post(name: .konektNativeCallAction, object: nil)
            }
        }
    }

    private func verifyCallTicket(_ ticket: String, completion: @escaping (Bool) -> Void) {
        let parts = ticket.split(separator: ".")
        guard let first = parts.first else { completion(false); return }
        var encoded = String(first).replacingOccurrences(of: "-", with: "+").replacingOccurrences(of: "_", with: "/")
        while encoded.count % 4 != 0 { encoded.append("=") }
        guard let data = Data(base64Encoded: encoded),
              let claims = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
              let urlString = claims["status_url"] as? String,
              let url = URL(string: urlString) else { completion(false); return }
        var components = URLComponents(url: url, resolvingAgainstBaseURL: false)
        components?.queryItems = [URLQueryItem(name: "platform", value: "ios"), URLQueryItem(name: "phase", value: "ui_shown")]
        guard let statusURL = components?.url else { completion(false); return }
        var request = URLRequest(url: statusURL)
        request.httpMethod = "POST"
        request.timeoutInterval = 3
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.httpBody = try? JSONSerialization.data(withJSONObject: ["ticket": ticket])
        URLSession.shared.dataTask(with: request) { data, response, error in
            var valid = false
            if error == nil, (response as? HTTPURLResponse)?.statusCode == 200,
               let data, let object = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
               let value = object["valid"] as? Bool { valid = value }
            DispatchQueue.main.async { completion(valid) }
        }.resume()
    }

    func provider(_ provider: CXProvider, perform action: CXAnswerCallAction) {
        saveAction(callUUID: action.callUUID, action: "accept")
        action.fulfill()
    }

    func provider(_ provider: CXProvider, perform action: CXEndCallAction) {
        saveAction(callUUID: action.callUUID, action: "decline")
        action.fulfill()
    }

    func providerDidReset(_ provider: CXProvider) { callUUIDs.removeAll() }

    private func saveAction(callUUID: UUID, action: String) {
        guard let pair = callUUIDs.first(where: { $0.value == callUUID }) else { return }
        var value = UserDefaults.standard.dictionary(forKey: "konekt.pendingCallAction") ?? [:]
        value["callId"] = pair.key
        value["action"] = action
        UserDefaults.standard.set(value, forKey: "konekt.pendingCallAction")
        NotificationCenter.default.post(name: .konektNativeCallAction, object: nil)
    }
}

extension Notification.Name {
    static let konektVoipToken = Notification.Name("KonektVoipToken")
    static let konektNativeCallAction = Notification.Name("KonektNativeCallAction")
}

@objc(KonektCallsPlugin)
final class KonektCallsPlugin: CAPPlugin, CAPBridgedPlugin {
    let identifier = "KonektCallsPlugin"
    let jsName = "KonektCalls"
    let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "startVoipRegistration", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "consumePendingAction", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "consumePendingVoipToken", returnType: CAPPluginReturnPromise)
    ]
    private var observers: [NSObjectProtocol] = []

    override func load() {
        observers.append(NotificationCenter.default.addObserver(forName: .konektNativeCallAction, object: nil, queue: .main) { [weak self] _ in self?.notifyListeners("callAction", data: UserDefaults.standard.dictionary(forKey: "konekt.pendingCallAction") as? [String: Any] ?? [:]) })
        observers.append(NotificationCenter.default.addObserver(forName: .konektVoipToken, object: nil, queue: .main) { [weak self] note in
            if let token = note.object as? String { self?.notifyListeners("voipToken", data: ["token": token]) }
        })
    }

    @objc func startVoipRegistration(_ call: CAPPluginCall) { KonektCallCoordinator.shared.startVoipRegistration(); call.resolve() }
    @objc func consumePendingAction(_ call: CAPPluginCall) {
        let value = UserDefaults.standard.dictionary(forKey: "konekt.pendingCallAction") as? [String: Any] ?? [:]
        UserDefaults.standard.removeObject(forKey: "konekt.pendingCallAction")
        call.resolve(value)
    }
    @objc func consumePendingVoipToken(_ call: CAPPluginCall) {
        call.resolve(["token": UserDefaults.standard.string(forKey: "konekt.pendingVoipToken") ?? ""])
    }
}

final class KonektBridgeViewController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        bridge?.registerPluginInstance(KonektCallsPlugin())
    }
}
