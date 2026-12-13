#import <XCTest/XCTest.h>
@interface Probe:XCTestCase @end
@implementation Probe
- (void)shot:(NSString *)name { XCTAttachment *s=[XCTAttachment attachmentWithScreenshot:XCUIScreen.mainScreen.screenshot];s.name=name;s.lifetime=XCTAttachmentLifetimeKeepAlways;[self addAttachment:s]; }
- (XCUIApplication *)app:(NSString *)mode { XCUIApplication *a=[[XCUIApplication alloc] initWithBundleIdentifier:@"com.novame.pressqa"];a.launchArguments=@[@"-PressProbeCase",mode];[a launch];return a; }
- (void)testFirstLayout {
 XCUIApplication *a=[self app:@"first"];
 XCTAssertTrue([a.buttons[@"Start"] waitForExistenceWithTimeout:30]);
 XCTAssertTrue(a.staticTexts[@"Press or Pass"].exists);XCTAssertFalse(a.buttons[@"History"].exists);
 XCTAssertEqualWithAccuracy(CGRectGetMidX(a.buttons[@"Start"].frame),CGRectGetMidX(a.frame),1);
 [self shot:@"first"];
}
- (void)testLongResultLayout {
 XCUIApplication *a=[self app:@"long-result"];
 XCTAssertTrue([a.buttons[@"View question"] waitForExistenceWithTimeout:30]);
 XCTAssertTrue(a.buttons[@"View question"].hittable);
 CGRect toggle=a.buttons[@"View question"].frame,footer=a.buttons[@"Join Plus"].frame;
 [self shot:@"before-expand"];
 [a.buttons[@"View question"] tap];
 XCUIElement *cost=[a.staticTexts matchingPredicate:[NSPredicate predicateWithFormat:@"label ENDSWITH 'for a day.'"]].firstMatch;
 XCTAssertTrue([cost waitForExistenceWithTimeout:5]);
 XCTAssertEqualWithAccuracy(CGRectGetMinY(toggle),CGRectGetMinY(a.buttons[@"View question"].frame),1);
 XCTAssertEqualWithAccuracy(CGRectGetMinY(footer),CGRectGetMinY(a.buttons[@"Join Plus"].frame),1);
 [self shot:@"expanded-top"];
 if(a.staticTexts[@"Swipe up for more"].exists){[[a.scrollViews.firstMatch.scrollViews elementBoundByIndex:0] swipeUp];}
 XCTAssertTrue(cost.hittable);
 XCUIElement *caption=[a.staticTexts matchingPredicate:[NSPredicate predicateWithFormat:@"label CONTAINS 'earworm'"]].firstMatch;
 XCTAssertTrue(caption.exists);XCTAssertGreaterThan(CGRectGetMinY(caption.frame),CGRectGetMaxY([a.staticTexts matchingPredicate:[NSPredicate predicateWithFormat:@"label == %@",@"Passed"]].firstMatch.frame));
 XCTAssertLessThan(CGRectGetMaxY(cost.frame),CGRectGetMinY(a.buttons[@"Join Plus"].frame));
 [self shot:@"long-expanded"];
 XCTAssertTrue(a.buttons[@"Join Plus"].hittable);
 [a.buttons[@"History"] tap];XCTAssertTrue([a.staticTexts[@"Past rounds"] waitForExistenceWithTimeout:5]);
 XCTAssertFalse(a.buttons[@"History"].exists);
 XCUIElement *row=[a.buttons matchingPredicate:[NSPredicate predicateWithFormat:@"label BEGINSWITH 'Round 6:'"]].firstMatch;
 [row tap];[self shot:@"long-history"];[row tap];[self shot:@"history"];
}
- (void)testOverflow {
 XCUIApplication *a=[self app:@"overflow"];
 XCUIElement *toggle=a.buttons[@"View question"],*footer=a.buttons[@"Join Plus"];
 XCTAssertTrue([toggle waitForExistenceWithTimeout:30]);
 CGRect top=toggle.frame,bottom=footer.frame;
 [toggle tap];
 XCUIElement *hint=[a.staticTexts matchingPredicate:[NSPredicate predicateWithFormat:@"label == %@",@"Swipe up for more"]].firstMatch;
 XCTAssertTrue([hint waitForExistenceWithTimeout:5]);
 [self shot:@"overflow-before"];
 XCUIElement *body=[a.scrollViews.firstMatch.scrollViews elementBoundByIndex:0];
 XCTAssertTrue(body.hittable);
 XCTAssertLessThan(CGRectGetMaxY(body.frame),CGRectGetMinY(bottom)-8);
 [body swipeUp];
 [self expectationForPredicate:[NSPredicate predicateWithFormat:@"exists == NO"] evaluatedWithObject:hint handler:nil];
 [self waitForExpectationsWithTimeout:4 handler:nil];
 XCTAssertEqualWithAccuracy(CGRectGetMinY(toggle.frame),CGRectGetMinY(top),1);
 XCTAssertEqualWithAccuracy(CGRectGetMinY(footer.frame),CGRectGetMinY(bottom),1);
 XCTAssertTrue(footer.hittable);
 [self shot:@"overflow-after"];
}
- (void)testPressAndResult {
 XCUIApplication *a=[self app:@"short"];XCTAssertTrue([a.buttons[@"Start"] waitForExistenceWithTimeout:30]);XCTAssertTrue(a.buttons[@"Start"].hittable);[self shot:@"start"];
 [a.buttons[@"Start"] tap];XCTAssertTrue([a.buttons[@"Press"] waitForExistenceWithTimeout:5]);XCTAssertTrue(a.buttons[@"Press"].hittable);XCTAssertFalse(a.buttons[@"Pass"].exists);[self shot:@"question"];
 [a.buttons[@"Press"] pressForDuration:0.35];XCTAssertTrue([a.buttons[@"Continue to results"] waitForExistenceWithTimeout:5]);
 NSPredicate *enabled=[NSPredicate predicateWithFormat:@"enabled == YES"];[self expectationForPredicate:enabled evaluatedWithObject:a.buttons[@"Continue to results"] handler:nil];[self waitForExpectationsWithTimeout:5 handler:nil];[self shot:@"personal"];
 [a.buttons[@"Continue to results"] tap];XCTAssertTrue([a.buttons[@"Join Plus"] waitForExistenceWithTimeout:5]);if(!a.buttons[@"Join Plus"].hittable)[a.scrollViews.firstMatch swipeUp];XCTAssertTrue(a.buttons[@"Join Plus"].hittable);[self shot:@"result"];
 XCTAssertTrue(a.buttons[@"View question"].exists);[a.buttons[@"View question"] tap];[self shot:@"result-question-expanded"];[a.buttons[@"View question"] tap];
 [a.buttons[@"History"] tap];XCTAssertTrue([a.buttons[@"Round 1: The Age Swap"] waitForExistenceWithTimeout:5]);[a.buttons[@"Round 1: The Age Swap"] tap];[self shot:@"history-expanded"];
}
- (void)testHistoryReturnsToStart {
 XCUIApplication *a=[self app:@"short"];XCTAssertTrue([a.buttons[@"Start"] waitForExistenceWithTimeout:30]);
 [a.buttons[@"History"] tap];XCTAssertTrue([a.staticTexts[@"Past rounds"] waitForExistenceWithTimeout:5]);[a.buttons[@"Back"] tap];
 XCTAssertTrue([a.buttons[@"Start"] waitForExistenceWithTimeout:5]);XCTAssertFalse(a.buttons[@"Nudge Sam"].exists);
}
- (void)testSecondRoundEntryAndNextButton {
 for(NSString *mode in @[@"next-entry",@"next-button"]){
  XCUIApplication *a=[self app:mode];
  if([mode isEqualToString:@"next-button"]){XCTAssertTrue([a.buttons[@"Next Question"] waitForExistenceWithTimeout:30]);[a.buttons[@"Next Question"] tap];}
  if([mode isEqualToString:@"next-entry"]){
   XCTAssertTrue([a.buttons[@"Start"] waitForExistenceWithTimeout:30]);[self shot:mode];[a.buttons[@"Start"] tap];
  }
  XCTAssertTrue([a.buttons[@"Press"] waitForExistenceWithTimeout:5]);
  XCTAssertFalse(a.buttons[@"Start"].exists);
  XCTAssertFalse(a.staticTexts[@"Not Played Yet"].exists);XCTAssertFalse(a.staticTexts[@"Awaiting result"].exists);XCTAssertFalse(a.buttons[@"Nudge Sam"].exists);
  [self shot:@"second-question"];
  [a terminate];
 }
}
- (void)testPendingChoiceWithoutSystemCopy {
 for(NSString *mode in @[@"pending-press",@"pending-pass"]){
  XCUIApplication *a=[self app:mode];XCTAssertTrue([a.staticTexts[@"Not Played Yet"] waitForExistenceWithTimeout:30]);
  XCTAssertTrue(a.staticTexts[[mode isEqualToString:@"pending-press"]?@"Pressed":@"Passed"].exists);
  XCTAssertFalse(a.buttons[@"Start"].exists);XCTAssertFalse(a.staticTexts[@"Awaiting result"].exists);
  XCTAssertFalse([a.staticTexts matchingPredicate:[NSPredicate predicateWithFormat:@"label CONTAINS[c] 'sync' OR label CONTAINS[c] 'saved'"]].count);
  [self shot:mode];[a terminate];
 }
}
- (void)testTimeoutAndWaiting {
 XCUIApplication *a=[self app:@"waiting"];XCTAssertTrue([a.buttons[@"Start"] waitForExistenceWithTimeout:30]);[a.buttons[@"Start"] tap];
 XCTAssertTrue([a.buttons[@"Continue to results"] waitForExistenceWithTimeout:14]);NSPredicate *enabled=[NSPredicate predicateWithFormat:@"enabled == YES"];[self expectationForPredicate:enabled evaluatedWithObject:a.buttons[@"Continue to results"] handler:nil];[self waitForExpectationsWithTimeout:5 handler:nil];[a.buttons[@"Continue to results"] tap];
 XCTAssertTrue([a.staticTexts[@"Not Played Yet"] waitForExistenceWithTimeout:5]);XCTAssertTrue(a.staticTexts[@"Passed"].exists);XCTAssertFalse(a.buttons[@"Next Question"].exists);[self shot:@"waiting-timeout"];
 XCTAssertTrue(a.buttons[@"Nudge Sam"].hittable);[a.buttons[@"Nudge Sam"] tap];
 XCUIElement *spinner=a.buttons[@"Sending nudge"];
 NSDate *deadline=[NSDate dateWithTimeIntervalSinceNow:0.85];
 while(!spinner.exists&&deadline.timeIntervalSinceNow>0){[NSThread sleepForTimeInterval:0.02];}
 XCTAssertTrue(spinner.exists);XCTAssertFalse(spinner.enabled);
 [self shot:@"nudge-spinner"];
 XCTAssertTrue([a.buttons[@"Nudge Sent"] waitForExistenceWithTimeout:2]);XCTAssertFalse(a.buttons[@"Nudge Sent"].enabled);
 [self shot:@"nudge-sent"];
}
- (void)testBackgroundCancelsTimer {
 XCUIApplication *a=[self app:@"short"];XCTAssertTrue([a.buttons[@"Start"] waitForExistenceWithTimeout:30]);[a.buttons[@"Start"] tap];XCTAssertTrue([a.buttons[@"Press"] waitForExistenceWithTimeout:5]);
 [[XCUIDevice sharedDevice] pressButton:XCUIDeviceButtonHome];[a activate];XCTAssertTrue([a.buttons[@"Start"] waitForExistenceWithTimeout:8]);XCTAssertFalse(a.buttons[@"Continue to results"].exists);[self shot:@"returned-start"];
 [a terminate];[a launch];XCTAssertTrue([a.buttons[@"Start"] waitForExistenceWithTimeout:15]);
}
- (void)testFeedbackSurvivesBackground {
 XCUIApplication *a=[self app:@"short"];XCTAssertTrue([a.buttons[@"Start"] waitForExistenceWithTimeout:30]);[a.buttons[@"Start"] tap];
 XCTAssertTrue([a.buttons[@"Press"] waitForExistenceWithTimeout:5]);[a.buttons[@"Press"] tap];
 XCTAssertTrue([a.buttons[@"Continue to results"] waitForExistenceWithTimeout:5]);
 [[XCUIDevice sharedDevice] pressButton:XCUIDeviceButtonHome];[a activate];
 XCTAssertTrue([a.buttons[@"Continue to results"] waitForExistenceWithTimeout:5]);[a.buttons[@"Continue to results"] tap];
 XCTAssertTrue([a.buttons[@"Join Plus"] waitForExistenceWithTimeout:5]);[self shot:@"feedback-resumed-result"];
}
- (void)testLongestQuestion {
 XCUIApplication *a=[self app:@"long"];XCTAssertTrue([a.buttons[@"Start"] waitForExistenceWithTimeout:30]);[a.buttons[@"Start"] tap];
 XCTAssertTrue([a.buttons[@"Press"] waitForExistenceWithTimeout:5]);XCTAssertTrue(a.buttons[@"Press"].hittable);[self shot:@"longest-question"];[a.buttons[@"Press"] tap];
}
- (void)testReactionsAndResultRevisit {
 for(NSString *kind in @[@"negative",@"positive",@"result"]){
  XCUIApplication *a=[self app:kind];XCTAssertTrue([a.buttons[@"Join Plus"] waitForExistenceWithTimeout:30]);[self shot:kind];[a terminate];
 }
}
@end
