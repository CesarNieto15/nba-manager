package cl.jean.nbamanager;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(SaveSharePlugin.class);
        super.onCreate(savedInstanceState);
    }
}
