#import "AppDelegate.h"

#import <React/RCTBundleURLProvider.h>
#import <React/RCTConstants.h>
#import <React/RCTLinkingManager.h>
#import <Firebase.h>

@interface TodayWhatSceneDelegate : UIResponder <UIWindowSceneDelegate>

@property (nonatomic, strong) UIWindow *window;

@end

@interface AppDelegate ()

@property (nonatomic, copy) NSDictionary *launchOptions;

- (void)connectWindowToScene:(UIWindowScene *)windowScene
                     options:(UISceneConnectionOptions *)connectionOptions;

@end

@implementation AppDelegate

- (BOOL)application:(UIApplication *)application didFinishLaunchingWithOptions:(NSDictionary *)launchOptions
{
  // F-27(v1.23, 원격 푸시 알림/FCM): Firebase 초기화는 `GoogleService-Info.plist`(이 타깃의 Copy
  // Bundle Resources에 포함되어야 함, document/architect/logic.md §13.10)를 읽어 수행된다.
  // 표준 설치 절차에 따라 didFinishLaunchingWithOptions 최상단에서 1회 호출한다.
  [FIRApp configure];

  self.moduleName = @"TodayWhat";
  // You can add your custom initial props in the dictionary below.
  // They will be passed down to the ViewController used by React Native.
  self.initialProps = @{};

  if (application.applicationState == UIApplicationStateBackground) {
    return [super application:application didFinishLaunchingWithOptions:launchOptions];
  }

  self.launchOptions = launchOptions;
  return YES;
}

- (void)connectWindowToScene:(UIWindowScene *)windowScene
                     options:(UISceneConnectionOptions *)connectionOptions
{
  UIApplication *application = UIApplication.sharedApplication;
  if (!self.window) {
    NSMutableDictionary *launchOptions = [NSMutableDictionary dictionaryWithDictionary:self.launchOptions ?: @{}];
    NSURL *initialURL = connectionOptions.URLContexts.anyObject.URL;
    if (initialURL) {
      launchOptions[UIApplicationLaunchOptionsURLKey] = initialURL;
    }
    [super application:application didFinishLaunchingWithOptions:launchOptions];
    self.launchOptions = nil;
  } else {
    for (UIOpenURLContext *context in connectionOptions.URLContexts) {
      [RCTLinkingManager application:application openURL:context.URL options:@{}];
    }
  }

  self.window.windowScene = windowScene;
}

- (NSURL *)sourceURLForBridge:(RCTBridge *)bridge
{
  return [self bundleURL];
}

- (NSURL *)bundleURL
{
#if DEBUG
  return [[RCTBundleURLProvider sharedSettings] jsBundleURLForBundleRoot:@"index"];
#else
  return [[NSBundle mainBundle] URLForResource:@"main" withExtension:@"jsbundle"];
#endif
}

@end

@implementation TodayWhatSceneDelegate

- (void)scene:(UIScene *)scene
    willConnectToSession:(UISceneSession *)session
                 options:(UISceneConnectionOptions *)connectionOptions
{
  if (![scene isKindOfClass:[UIWindowScene class]]) {
    return;
  }

  AppDelegate *appDelegate = (AppDelegate *)UIApplication.sharedApplication.delegate;
  [appDelegate connectWindowToScene:(UIWindowScene *)scene options:connectionOptions];
  self.window = appDelegate.window;
  [self.window makeKeyAndVisible];
}

- (void)scene:(UIScene *)scene openURLContexts:(NSSet<UIOpenURLContext *> *)URLContexts
{
  for (UIOpenURLContext *context in URLContexts) {
    [RCTLinkingManager application:UIApplication.sharedApplication openURL:context.URL options:@{}];
  }
}

- (void)windowScene:(UIWindowScene *)windowScene
    didUpdateCoordinateSpace:(id<UICoordinateSpace>)previousCoordinateSpace
        interfaceOrientation:(UIInterfaceOrientation)previousInterfaceOrientation
             traitCollection:(UITraitCollection *)previousTraitCollection
{
  [[NSNotificationCenter defaultCenter] postNotificationName:RCTWindowFrameDidChangeNotification
                                                      object:self];
}

@end
