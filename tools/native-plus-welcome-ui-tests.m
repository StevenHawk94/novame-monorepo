#import <XCTest/XCTest.h>
@interface Probe:XCTestCase @end
@implementation Probe
- (void)testWelcome {
    XCUIApplication *app=[[XCUIApplication alloc] initWithBundleIdentifier:@"com.novame.welcomeqa"];
    [app launch];
    XCUIElement *done=app.buttons[@"Done"],*replay=app.buttons[@"Replay the celebration"];
    XCTAssertTrue([done waitForExistenceWithTimeout:60]);
    XCTAssertTrue(replay.hittable);
    XCTAssertLessThan(CGRectGetMaxY(replay.frame),CGRectGetMinY(done.frame));
    XCTAssertGreaterThanOrEqual(done.frame.size.height,44);
    [replay tap];
    NSPredicate *visible=[NSPredicate predicateWithFormat:@"hittable == YES"];
    [self expectationForPredicate:visible evaluatedWithObject:done handler:nil];
    [self waitForExpectationsWithTimeout:10 handler:nil];
    XCTAttachment *screen=[XCTAttachment attachmentWithScreenshot:XCUIScreen.mainScreen.screenshot];
    screen.name=@"celebration";screen.lifetime=XCTAttachmentLifetimeKeepAlways;
    [self addAttachment:screen];
    [done tap];
    XCTAssertTrue([app.staticTexts[@"Welcome closed"] waitForExistenceWithTimeout:10]);
    XCTAssertFalse(replay.exists);
}
@end
