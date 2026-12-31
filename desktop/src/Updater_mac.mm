#include "Updater.h"

#import <Sparkle/Sparkle.h>

/** Lo que Sparkle cuenta de cada comprobación, pasado a quien lo usa. */
@interface TrastazoUpdaterDelegate : NSObject <SPUUpdaterDelegate>
@property (nonatomic) trastazo::UpdateSource* source;
/** Está en marcha la comprobación del arranque, y mientras tanto Sparkle no admite otra. */
@property (nonatomic) BOOL probing;
/** Se ha pedido ver la actualización mientras tanto. */
@property (nonatomic) BOOL showPending;
@end

@implementation TrastazoUpdaterDelegate

// Sparkle no comprueba nada por su cuenta, y así no abre ninguna ventana sola.
- (BOOL)updater: (SPUUpdater*) updater mayPerformUpdateCheck: (SPUUpdateCheck) check error: (NSError**) error
{
    return check != SPUUpdateCheckUpdatesInBackground;
}

- (void)updater: (SPUUpdater*) updater didFindValidUpdate: (SUAppcastItem*) item
{
    if (self.source != nullptr && self.source->onVersion)
        self.source->onVersion (juce::String::fromUTF8 (item.displayVersionString.UTF8String));
}

- (void)updaterDidNotFindUpdate: (SPUUpdater*) updater error: (NSError*) error
{
    if (self.source != nullptr && self.source->onNoVersion)
        self.source->onNoVersion();
}

- (void)updater: (SPUUpdater*) updater didAbortWithError: (NSError*) error
{
    if (self.source == nullptr || ! self.source->onFailure)
        return;

    using trastazo::UpdateFailure;
    auto failure = UpdateFailure::other;
    if ([error.domain isEqualToString: SUSparkleErrorDomain])
    {
        if (error.code == SURunningFromDiskImageError)
            failure = UpdateFailure::readOnlyVolume;
        else if (error.code == SURunningTranslocated)
            failure = UpdateFailure::translocated;
    }
    self.source->onFailure (failure);
}

- (void)updater: (SPUUpdater*) updater didFinishUpdateCycleForUpdateCheck: (SPUUpdateCheck) check error: (NSError*) error
{
    if (check != SPUUpdateCheckUpdateInformation)
        return;

    self.probing = NO;
    if (self.showPending)
    {
        self.showPending = NO;
        [updater checkForUpdates];
    }
}

@end

namespace trastazo
{
namespace
{
class SparkleSource final : public UpdateSource
{
public:
    SparkleSource()
    {
        // «No instalar esta versión» vale como «para luego»: al volver a abrir, se avisa otra vez.
        for (NSString* skipped in @[ @"SUSkippedVersion", @"SUSkippedMajorVersion", @"SUSkippedMajorSubreleaseVersion" ])
            [NSUserDefaults.standardUserDefaults removeObjectForKey: skipped];

        delegate = [TrastazoUpdaterDelegate new];
        delegate.source = this;
        controller = [[SPUStandardUpdaterController alloc] initWithStartingUpdater: NO
                                                                   updaterDelegate: delegate
                                                                userDriverDelegate: nil];
        // Sin la ventana de error de `startUpdater` del controlador: aquí solo se apunta.
        NSError* error = nil;
        started = [controller.updater startUpdater: &error];
        if (! started)
            NSLog (@"No se han podido iniciar las actualizaciones: %@", error);
    }

    ~SparkleSource() override { delegate.source = nullptr; }

    void checkForInformation() override
    {
        if (! started)
            return;

        delegate.probing = YES;
        [controller.updater checkForUpdateInformation];
    }

    void showUpdate() override
    {
        if (! started)
            return;

        if (delegate.probing)
            delegate.showPending = YES;
        else
            [controller.updater checkForUpdates];
    }

private:
    TrastazoUpdaterDelegate* delegate = nil;
    SPUStandardUpdaterController* controller = nil;
    BOOL started = NO;
};
}

std::unique_ptr<UpdateSource> createUpdateSource()
{
    // Sin clave pública no se podría comprobar ninguna descarga.
    if ([NSBundle.mainBundle objectForInfoDictionaryKey: @"SUPublicEDKey"] == nil)
        return nullptr;

    return std::make_unique<SparkleSource>();
}
}
