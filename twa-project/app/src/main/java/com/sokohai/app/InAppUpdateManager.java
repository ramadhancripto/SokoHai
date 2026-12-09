package com.sokohai.app;

import android.app.Activity;
import android.app.AlertDialog;
import android.util.Log;
import android.widget.Toast;

import com.google.android.play.core.appupdate.AppUpdateInfo;
import com.google.android.play.core.appupdate.AppUpdateManager;
import com.google.android.play.core.appupdate.AppUpdateManagerFactory;
import com.google.android.play.core.install.InstallState;
import com.google.android.play.core.install.InstallStateUpdatedListener;
import com.google.android.play.core.install.model.AppUpdateType;
import com.google.android.play.core.install.model.InstallStatus;
import com.google.android.play.core.install.model.UpdateAvailability;

/**
 * Google Play in-app updates for the SokoHai TWA.
 *
 * <p>This is the Android-native update channel. It only works for builds installed
 * from Google Play: Play Core returns UPDATE_NOT_AVAILABLE for sideloaded / debug
 * APKs, in which case this class stays completely inert (no crash, no fake UI).
 *
 * <ul>
 *   <li>Immediate updates are used only when Play marks the release as high priority
 *       (updatePriority() &gt;= 5) and immediate updates are allowed.</li>
 *   <li>Otherwise a flexible update downloads in the background; the user keeps using
 *       the app, and once the download completes we ask before restarting. Play applies
 *       the update and preserves app data, login state and offline data.</li>
 * </ul>
 *
 * <p>No silent installation or security bypass is performed: Play owns the download
 * and install. This class only requests and observes it.
 */
public final class InAppUpdateManager {

    private static final String TAG = "SokoHaiUpdate";
    private static final int REQUEST_CODE = 90210;
    /** Play priority threshold for forcing an immediate update. */
    private static final int IMMEDIATE_PRIORITY = 5;

    private final Activity activity;
    private final AppUpdateManager manager;
    private boolean restartPromptShown = false;
    private boolean flexibleDownloadAnnounced = false;

    private final InstallStateUpdatedListener listener = state -> handleInstallState(state);

    public InAppUpdateManager(Activity activity) {
        this.activity = activity;
        this.manager = AppUpdateManagerFactory.create(activity.getApplicationContext());
        try {
            manager.registerListener(listener);
        } catch (Throwable t) {
            Log.d(TAG, "Play Core listener unavailable: " + t.getMessage());
        }
    }

    /** Call from Activity.onCreate. */
    public void checkForUpdate() {
        try {
            manager.getAppUpdateInfo()
                    .addOnSuccessListener(this::onUpdateInfo)
                    .addOnFailureListener(e -> Log.d(TAG, "Update check unavailable: " + e.getMessage()));
        } catch (Throwable t) {
            // Play Store / Play Core not present (e.g. sideloaded debug build).
            Log.d(TAG, "Play in-app updates not available: " + t.getMessage());
        }
    }

    /** Call from Activity.onResume: finishes a pending flexible update / resumes immediate. */
    public void onResume() {
        try {
            manager.getAppUpdateInfo().addOnSuccessListener(info -> {
                if (info.installStatus() == InstallStatus.DOWNLOADED) {
                    promptRestart();
                    return;
                }
                if (info.updateAvailability() == UpdateAvailability.DEVELOPER_TRIGGERED_UPDATE_IN_PROGRESS
                        && info.isUpdateTypeAllowed(AppUpdateType.IMMEDIATE)) {
                    startUpdateFlow(info, AppUpdateType.IMMEDIATE);
                }
            }).addOnFailureListener(e -> Log.d(TAG, "Resume update check unavailable: " + e.getMessage()));
        } catch (Throwable t) {
            Log.d(TAG, "Resume update check failed: " + t.getMessage());
        }
    }

    /** Call from Activity.onActivityResult. */
    public void onActivityResult(int requestCode, int resultCode) {
        if (requestCode != REQUEST_CODE) return;
        if (resultCode != Activity.RESULT_OK) {
            Log.d(TAG, "User postponed the update flow (resultCode=" + resultCode + ")");
        }
    }

    /** Call from Activity.onDestroy. */
    public void onDestroy() {
        try {
            manager.unregisterListener(listener);
        } catch (Throwable t) {
            Log.d(TAG, "Unable to unregister Play listener: " + t.getMessage());
        }
    }

    private void onUpdateInfo(AppUpdateInfo info) {
        int availability = info.updateAvailability();
        if (availability != UpdateAvailability.UPDATE_AVAILABLE) {
            Log.d(TAG, "No Play update available (availability=" + availability + ")");
            return;
        }

        boolean immediate = info.isUpdateTypeAllowed(AppUpdateType.IMMEDIATE)
                && info.updatePriority() >= IMMEDIATE_PRIORITY;
        if (immediate) {
            startUpdateFlow(info, AppUpdateType.IMMEDIATE);
            return;
        }
        if (info.isUpdateTypeAllowed(AppUpdateType.FLEXIBLE)) {
            if (!flexibleDownloadAnnounced) {
                flexibleDownloadAnnounced = true;
                toast(R.string.update_downloading);
            }
            startUpdateFlow(info, AppUpdateType.FLEXIBLE);
        }
    }

    private void startUpdateFlow(AppUpdateInfo info, int type) {
        try {
            manager.startUpdateFlowForResult(info, type, activity, REQUEST_CODE);
        } catch (Throwable t) {
            Log.w(TAG, "Unable to start Play update flow: " + t.getMessage());
        }
    }

    private void handleInstallState(InstallState state) {
        int status = state.installStatus();
        if (status == InstallStatus.DOWNLOADED) {
            promptRestart();
        } else if (status == InstallStatus.FAILED || status == InstallStatus.CANCELED) {
            Log.w(TAG, "Update download finished with status " + status);
            toast(R.string.update_failed);
        }
    }

    private void promptRestart() {
        if (restartPromptShown || activity.isFinishing()) return;
        restartPromptShown = true;
        activity.runOnUiThread(() -> {
            if (activity.isFinishing()) return;
            new AlertDialog.Builder(activity)
                    .setTitle(R.string.update_ready_title)
                    .setMessage(R.string.update_ready_message)
                    .setPositiveButton(R.string.update_restart_now, (dialog, which) -> {
                        try {
                            manager.completeUpdate();
                        } catch (Throwable t) {
                            Log.w(TAG, "completeUpdate failed: " + t.getMessage());
                        }
                    })
                    .setNegativeButton(R.string.update_later, (dialog, which) -> restartPromptShown = false)
                    .setCancelable(false)
                    .show();
        });
    }

    private void toast(int resId) {
        activity.runOnUiThread(() -> {
            if (!activity.isFinishing()) {
                Toast.makeText(activity, resId, Toast.LENGTH_LONG).show();
            }
        });
    }
}
