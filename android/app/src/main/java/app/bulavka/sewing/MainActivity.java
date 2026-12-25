package app.bulavka.sewing;

import android.os.Bundle;
import androidx.core.view.WindowCompat;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(AppUpdaterPlugin.class);
        super.onCreate(savedInstanceState);
        // Keep system status bar & navigation bar outside WebView so header buttons are never covered
        WindowCompat.setDecorFitsSystemWindows(getWindow(), true);
    }
}
