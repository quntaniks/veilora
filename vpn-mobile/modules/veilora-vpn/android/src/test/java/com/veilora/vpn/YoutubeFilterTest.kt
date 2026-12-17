package com.veilora.vpn

import org.junit.Assert.*
import org.junit.Test

class YoutubeFilterTest {
  @Test fun blocksAdsOnly() {
    assertTrue(YoutubeFilter.blocks("ad.doubleclick.net", "/"))
    assertTrue(YoutubeFilter.blocks("m.youtube.com", "/pagead/ads"))
    assertFalse(YoutubeFilter.blocks("m.youtube.com", "/youtubei/v1/player"))
    assertFalse(YoutubeFilter.blocks("r1.googlevideo.com", "/videoplayback"))
    assertFalse(YoutubeFilter.blocks("notdoubleclick.net", "/"))
    assertFalse(YoutubeFilter.isPage("youtube.com.other.test"))
  }
}
